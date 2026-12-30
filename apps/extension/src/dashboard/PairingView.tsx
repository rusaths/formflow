import { useSyncExternalStore } from 'react';
import QRCode from 'qrcode';
import {
  buildPairingLink, connectDesktop, createInvitation, createPeer, heartbeat, readScanner, receiveFiles, revokeInvitation, signInAnonymously,
  type Invitation, type SignedInUser
} from '@formflow/shared-utils';
import { mergeRecords } from '../storage/database';
import gsap from 'gsap';
import { ReceivedPages } from './ReceivedPages';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  databaseUrl: import.meta.env.VITE_FIREBASE_DATABASE_URL
};
const button = 'rounded-full border border-white/70 bg-white/50 backdrop-blur-xl shadow-lg px-4 py-2 cursor-pointer disabled:opacity-50';

type Status = 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'lost' | 'expired';
interface Session { user: SignedInUser; invitation: Invitation; deadline: number; peer?: RTCPeerConnection; stop?: () => void }

async function saveDocument(info: { id: string; mimeType: string }, data: ArrayBuffer) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([data], { type: info.mimeType }));
  });
  await mergeRecords({ students: [], batches: [], documents: [
    { key: info.id, mimeType: info.mimeType, dataUrl, createdAt: new Date().toISOString() }
  ] });
}

// The session lives outside the component, so changing views keeps the pairing.
let view = { status: 'idle' as Status, token: '', qr: '', error: '', received: 0 };
const listeners = new Set<() => void>();
const set = (next: Partial<typeof view>) => { view = { ...view, ...next }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
let session: Session | null = null;
let generation = 0;
let timer: ReturnType<typeof setInterval> | undefined;

const fail = (reason: unknown) => set({ error: reason instanceof Error ? reason.message : 'Pairing failed.' });

async function end(next: Status) {
  generation += 1;
  clearInterval(timer);
  const old = session;
  session = null;
  set({ status: next, qr: '', token: '' });
  old?.stop?.();
  old?.peer?.close();
  if (old && !old.stop) await revokeInvitation(config, old.user, old.invitation.sessionId).catch(fail);
}

async function connect(current: Session) {
  clearInterval(timer);
  set({ status: 'connecting', qr: '', token: '' });
  const peer = createPeer({ url: import.meta.env.VITE_TURN_URL, username: import.meta.env.VITE_TURN_USERNAME, credential: import.meta.env.VITE_TURN_CREDENTIAL });
  current.peer = peer;
  try {
    const channel = await connectDesktop({ config, user: current.user, invitation: current.invitation, peer });
    if (session !== current) return;
    receiveFiles(channel, async (info, data) => {
      await saveDocument(info, data);
      set({ received: view.received + 1 });
    });
    current.stop = heartbeat(channel, () => void end('lost'));
    set({ status: 'connected' });
    await revokeInvitation(config, current.user, current.invitation.sessionId).catch(fail);
  } catch (reason) {
    if (session !== current) return;
    fail(reason);
    await end('idle');
  }
}

async function start() {
  set({ error: '' });
  await end('creating');
  const attempt = generation;
  try {
    const user = await signInAnonymously(config);
    const invitation = await createInvitation(config, user);
    const scannerUrl = import.meta.env.VITE_SCANNER_URL;
    if (!scannerUrl) throw new Error('Set VITE_SCANNER_URL in .env.local, then rebuild.');
    // The camera app opens this link; the session token is after the #.
    const token = buildPairingLink(scannerUrl, invitation);
    const qr = await QRCode.toDataURL(token, { width: 240 });
    if (attempt !== generation) return await revokeInvitation(config, user, invitation.sessionId);
    const current: Session = { user, invitation, deadline: Date.now() + 300_000 };
    session = current;
    set({ token, qr, received: 0, status: 'waiting' });
    timer = setInterval(async () => {
      if (Date.now() > current.deadline) return void end('expired');
      try {
        const scanner = await readScanner(config, user, invitation.sessionId);
        if (scanner && session === current && !current.peer) await connect(current);
      } catch (reason) {
        fail(reason);
      }
    }, 2000);
  } catch (reason) {
    if (attempt === generation) set({ status: 'idle' });
    fail(reason);
  }
}

export function PairingView() {
  const { status, token, qr, error, received } = useSyncExternalStore(subscribe, () => view);
  if (!config.apiKey || !config.databaseUrl) {
    return <p className="mt-4 text-sm">Firebase settings are missing. Add them to .env.local and rebuild.</p>;
  }

  return (
    <>
    <div className="mt-4 space-y-3 rounded-3xl border border-white/70 bg-gradient-to-br from-sky-100/80 to-violet-100/80 p-6 text-sm shadow-xl backdrop-blur-xl">
      <p role="status">{{
        idle: 'No scanner paired.',
        creating: 'Creating a QR code…',
        waiting: 'Waiting for a scanner. This code expires in 5 minutes.',
        connecting: 'Scanner found. Connecting…',
        connected: `Connected. Files received and saved: ${received}. Keep this dashboard tab open.`,
        lost: 'The connection was lost. Create a new QR code.',
        expired: 'The code expired.'
      }[status]}</p>
      {qr && <img ref={(node) => { if (node) gsap.fromTo(node, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out' }); }} key={qr} src={qr} alt="Pairing QR code" width={240} height={240} />}
      {token && (
        <button type="button" className={button} onClick={() => void navigator.clipboard.writeText(token)}>
          Copy pairing link
        </button>
      )}{' '}
      <button type="button" className={button} disabled={status === 'creating'} onClick={() => void start()}>
        {status === 'idle' ? 'Show QR code' : 'New QR code'}
      </button>{' '}
      {(status === 'waiting' || status === 'connecting' || status === 'connected') && (
        <button type="button" className={button} onClick={() => void end('idle')}>Disconnect</button>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
      {(status === 'connected' || received > 0) && <ReceivedPages refresh={received} />}
    </>
  );
}
