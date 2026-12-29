import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildPairingLink, connectDesktop, createInvitation, createPeer, heartbeat, readScanner, receiveFiles, revokeInvitation, signInAnonymously,
  type Invitation, type SignedInUser
} from '@formflow/shared-utils';
import { mergeRecords } from '../storage/database';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  databaseUrl: import.meta.env.VITE_FIREBASE_DATABASE_URL
};
const scannerUrl = import.meta.env.VITE_SCANNER_URL || 'https://scanner.invalid/';
const button = 'rounded border border-slate-300 bg-white px-3 py-1.5 cursor-pointer disabled:opacity-50';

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

export function PairingView() {
  const [status, setStatus] = useState<Status>('idle');
  const [link, setLink] = useState('');
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [received, setReceived] = useState(0);
  const session = useRef<Session | null>(null);
  const generation = useRef(0); // Discards results from a cancelled attempt.

  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : 'Pairing failed.');

  const end = async (next: Status) => {
    generation.current += 1;
    const old = session.current;
    session.current = null;
    setStatus(next);
    setQr('');
    setLink('');
    old?.stop?.();
    old?.peer?.close();
    // A connected session has already removed its signalling data.
    if (old && !old.stop) await revokeInvitation(config, old.user, old.invitation.sessionId).catch(fail);
  };

  const start = async () => {
    setError('');
    await end('creating');
    const attempt = generation.current;
    try {
      const user = await signInAnonymously(config);
      const invitation = await createInvitation(config, user);
      const url = buildPairingLink(scannerUrl, invitation);
      const image = await QRCode.toDataURL(url, { width: 240 });
      if (attempt !== generation.current) {
        return await revokeInvitation(config, user, invitation.sessionId);
      }
      setReceived(0);
      session.current = { user, invitation, deadline: Date.now() + 300_000 };
      setLink(url);
      setQr(image);
      setStatus('waiting');
    } catch (reason) {
      if (attempt === generation.current) setStatus('idle');
      fail(reason);
    }
  };

  const connect = async (current: Session) => {
    setStatus('connecting');
    setQr('');
    setLink('');
    const peer = createPeer({ url: import.meta.env.VITE_TURN_URL, username: import.meta.env.VITE_TURN_USERNAME, credential: import.meta.env.VITE_TURN_CREDENTIAL });
    current.peer = peer;
    try {
      const channel = await connectDesktop({ config, user: current.user, invitation: current.invitation, peer });
      if (session.current !== current) return;
      receiveFiles(channel, async (info, data) => {
        await saveDocument(info, data);
        setReceived((count) => count + 1);
      });
      current.stop = heartbeat(channel, () => void end('lost'));
      setStatus('connected');
      await revokeInvitation(config, current.user, current.invitation.sessionId).catch(fail);
    } catch (reason) {
      if (session.current !== current) return;
      fail(reason);
      await end('idle');
    }
  };

  useEffect(() => {
    if (status !== 'waiting') return;
    const timer = setInterval(async () => {
      const current = session.current;
      if (!current) return;
      if (Date.now() > current.deadline) return void end('expired');
      try {
        const scanner = await readScanner(config, current.user, current.invitation.sessionId);
        if (scanner && session.current === current && !current.peer) await connect(current);
      } catch (reason) {
        fail(reason);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [status]);

  // Leaving this view ends the session.
  useEffect(() => () => void end('idle'), []);

  if (!config.apiKey || !config.databaseUrl) {
    return <p className="mt-4 text-sm">Firebase settings are missing. Add them to .env.local and rebuild.</p>;
  }

  return (
    <div className="mt-4 space-y-3 text-sm">
      <p role="status">{{
        idle: 'No scanner paired.',
        creating: 'Creating a QR code…',
        waiting: 'Waiting for a scanner. This code expires in 5 minutes.',
        connecting: 'Scanner found. Connecting…',
        connected: `Connected. Files received and saved: ${received}. Keep this view open.`,
        lost: 'The connection was lost. Create a new QR code.',
        expired: 'The code expired.'
      }[status]}</p>
      {qr && <img src={qr} alt="Pairing QR code" width={240} height={240} />}
      {link && (
        <button type="button" className={button} onClick={() => void navigator.clipboard.writeText(link)}>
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
  );
}
