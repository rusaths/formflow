import {
  claimInvitation, connectScanner, createPeer, heartbeat, parsePairingLink, sendFile, signInAnonymously
} from '@formflow/shared-utils';
import {
  computeLaplacianVariance, detectDocumentBounds, enhanceDocumentReadability,
  requestRearCameraStream, warpPerspectiveImageData
} from './services/camera';
import jsQR from 'jsqr';
import gsap from 'gsap';
import './scanner-glass.css';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  databaseUrl: import.meta.env.VITE_FIREBASE_DATABASE_URL
};
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = element<HTMLVideoElement>('video');
const capture = element<HTMLButtonElement>('capture');
const send = element<HTMLButtonElement>('send');
const status = (text: string) => { element('status').textContent = text; };

// Pages stay in memory only, until the dashboard confirms it saved them.
let pages: Array<{ id: string; blob: Blob; url: string; blurry: boolean }> = [];
let channel: RTCDataChannel | undefined;
let sending = false;

function render() {
  const before = element('pages').childElementCount;
  element('pages').replaceChildren(...pages.map((page) => {
    const item = document.createElement('li');
    const image = Object.assign(new Image(), { src: page.url, alt: 'Captured page' });
    const remove = Object.assign(document.createElement('button'), { textContent: 'Remove', disabled: sending });
    remove.onclick = () => { drop(page.id); render(); };
    item.append(image, page.blurry ? ' Looks blurry ' : ' ', remove);
    return item;
  }));
  const added = element('pages').lastElementChild;
  if (added && pages.length > before) gsap.from(added, { y: 40, scale: 0.8, opacity: 0, duration: 0.5, ease: 'back.out' });
  send.disabled = sending || !channel || pages.length === 0;
}

function drop(id: string) {
  const page = pages.find((p) => p.id === id);
  if (page) URL.revokeObjectURL(page.url);
  pages = pages.filter((p) => p.id !== id);
}

capture.onclick = () => {
  if (!video.videoWidth) return;
  const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
  const context = canvas.getContext('2d')!;
  context.drawImage(video, 0, 0);
  const source = context.getImageData(0, 0, canvas.width, canvas.height);
  const { isBlurry } = computeLaplacianVariance(source);
  const warped = warpPerspectiveImageData(source, detectDocumentBounds(source).corners, 960, 1358);
  canvas.width = 960;
  canvas.height = 1358;
  context.putImageData(enhanceDocumentReadability(warped, 'document'), 0, 0);
  canvas.toBlob((blob) => {
    if (!blob) return status('Could not capture. Try again.');
    pages.push({ id: `${group}~${section.value}~${crypto.randomUUID()}`, blob, url: URL.createObjectURL(blob), blurry: isBlurry });
    render();
  }, 'image/jpeg', 0.92);
};

send.onclick = async () => {
  if (!channel) return;
  sending = true;
  render();
  try {
    for (const page of [...pages]) {
      status(`Sending… ${pages.length} left`);
      await sendFile(channel, { id: page.id, mimeType: 'image/jpeg' }, await page.blob.arrayBuffer());
      drop(page.id);
    }
    status('All pages saved by the dashboard.');
  } catch (error) {
    status(`${error instanceof Error ? error.message : 'Send failed.'} Unsent pages are still listed.`);
  }
  sending = false;
  render();
};

const paste = Object.assign(document.createElement('button'), { textContent: 'Paste link' });
send.after(paste);

// Each page is tagged with its student and section, inside its ID.
const newGroup = () => crypto.randomUUID().slice(0, 8);
let group = newGroup();
const section = document.createElement('select');
section.ariaLabel = 'Section';
for (const name of ['Student', 'Guardian', 'Other']) section.add(new Option(`${name} section`, name));
const next = Object.assign(document.createElement('button'), { textContent: 'Next student' });
next.onclick = () => { group = newGroup(); section.selectedIndex = 0; status('New student. Scan the student section.'); };
capture.before(section);
capture.after(next);
let pasted = '';
paste.onclick = () => { pasted = prompt('Paste the pairing link')?.trim() ?? ''; };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const readToken = (text: string) => {
  try {
    return parsePairingLink(new URL(text).hash);
  } catch {
    return null;
  }
};

// Set when the camera app opened this page from the QR code.
let opened = parsePairingLink(location.hash);
if (opened) history.replaceState(null, '', location.pathname); // Remove the secret from the address bar.

async function findInvitation(used: Set<string>) {
  if (opened) {
    const invitation = opened;
    opened = null;
    return invitation;
  }
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  for (;;) {
    let text = pasted;
    pasted = '';
    if (!text && video.videoWidth) {
      canvas.width = 640;
      canvas.height = Math.round(640 * video.videoHeight / video.videoWidth);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      text = jsQR(frame.data, frame.width, frame.height)?.data ?? '';
    }
    const invitation = readToken(text);
    if (invitation && !used.has(text)) {
      used.add(text);
      return invitation;
    }
    await pause(250);
  }
}

const used = new Set<string>();

async function pair() {
  paste.hidden = false;
  status('Point the camera at the QR code on your computer.');
  const invitation = await findInvitation(used);
  paste.hidden = true;
  status('Connecting…');
  try {
    const user = await signInAnonymously(config);
    if (!(await claimInvitation(config, user, invitation.sessionId))) {
      throw new Error('This code was already used or has expired.');
    }
    const connected = await connectScanner({ config, user, invitation, peer: createPeer({ url: import.meta.env.VITE_TURN_URL, username: import.meta.env.VITE_TURN_USERNAME, credential: import.meta.env.VITE_TURN_CREDENTIAL }) });
    channel = connected;
    heartbeat(connected, () => {
      channel = undefined;
      render();
      void pair(); // Captured pages stay; scan a new code to send them.
    });
    status('Connected.');
    gsap.from('#status', { scale: 0.9, duration: 0.4, ease: 'back.out' });
    render();
  } catch (error) {
    status(error instanceof Error ? error.message : 'Could not connect.');
    await pause(3000);
    void pair();
  }
}

async function start() {
  video.srcObject = await requestRearCameraStream();
  await video.play();
  capture.disabled = false;
  await pair();
}

void start().catch((error: unknown) => status(error instanceof Error ? error.message : 'Could not start.'));
