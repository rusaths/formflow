import {
  claimInvitation, connectScanner, createPeer, heartbeat, parsePairingLink, sendFile, signInAnonymously
} from '@formflow/shared-utils';
import {
  computeLaplacianVariance, detectDocumentBounds, enhanceDocumentReadability,
  requestRearCameraStream, warpPerspectiveImageData
} from './services/camera';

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
  element('pages').replaceChildren(...pages.map((page) => {
    const item = document.createElement('li');
    const image = Object.assign(new Image(), { src: page.url, alt: 'Captured page' });
    const remove = Object.assign(document.createElement('button'), { textContent: 'Remove', disabled: sending });
    remove.onclick = () => { drop(page.id); render(); };
    item.append(image, page.blurry ? ' Looks blurry ' : ' ', remove);
    return item;
  }));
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
    pages.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), blurry: isBlurry });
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

async function start() {
  const invitation = parsePairingLink(location.hash);
  if (!invitation) return;
  history.replaceState(null, '', location.pathname); // Remove the secret from the address bar.
  video.srcObject = await requestRearCameraStream();
  capture.disabled = false;
  status('Connecting…');
  const user = await signInAnonymously(config);
  if (!(await claimInvitation(config, user, invitation.sessionId))) {
    throw new Error('This code was already used or has expired.');
  }
  const connected = await connectScanner({ config, user, invitation, peer: createPeer({ url: import.meta.env.VITE_TURN_URL, username: import.meta.env.VITE_TURN_USERNAME, credential: import.meta.env.VITE_TURN_CREDENTIAL }) });
  channel = connected;
  heartbeat(connected, () => {
    channel = undefined;
    status('Connection lost. Keep this page open; captured pages cannot be sent without a new pairing.');
    render();
  });
  status('Connected.');
  render();
}

void start().catch((error: unknown) => status(error instanceof Error ? error.message : 'Could not start.'));
