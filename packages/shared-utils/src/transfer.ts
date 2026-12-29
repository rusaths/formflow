// WebRTC building blocks: authenticated signalling and checked file transfer.
const CHUNK = 16 * 1024;
const BUFFER_LIMIT = 1024 * 1024;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'application/pdf', 'application/json'];

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
const signed = (sessionId: string, role: string, sdp: string) => new TextEncoder().encode(JSON.stringify([sessionId, role, sdp]));

export type SignalRole = 'offer' | 'answer';

/** Signs a connection description so that changes made in Firebase are detected. */
export async function sealSignal(secret: string, sessionId: string, role: SignalRole, sdp: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret), signed(sessionId, role, sdp));
  return JSON.stringify({ sdp, mac: toHex(mac) });
}

export async function openSignal(secret: string, sessionId: string, role: SignalRole, sealed: string): Promise<string> {
  const { sdp, mac } = JSON.parse(sealed) as { sdp: string; mac: string };
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromHex(mac), signed(sessionId, role, sdp));
  if (!ok) throw new Error('The connection details failed verification.');
  return sdp;
}

export interface Channel extends EventTarget {
  bufferedAmount: number;
  bufferedAmountLowThreshold: number;
  send(data: string | ArrayBuffer): void;
}
export interface FileInfo { id: string; mimeType: string }

// Resolves on the first matching event; rejects if the channel closes or stalls.
function waitFor(channel: Channel, type: string, match: (event: Event) => boolean, ms = 30_000): Promise<Event> {
  return new Promise((resolve, reject) => {
    const done = (error?: Error, event?: Event) => {
      clearTimeout(timer);
      channel.removeEventListener(type, onEvent);
      channel.removeEventListener('close', onClose);
      if (error) reject(error);
      else resolve(event!);
    };
    const onEvent = (event: Event) => { if (match(event)) done(undefined, event); };
    const onClose = () => done(new Error('The connection closed.'));
    const timer = setTimeout(() => done(new Error('The transfer timed out.')), ms);
    channel.addEventListener(type, onEvent);
    channel.addEventListener('close', onClose);
  });
}

/** Resolves only after the receiver confirms that it saved the file. Send one file at a time. */
export async function sendFile(channel: Channel, info: FileInfo, data: ArrayBuffer): Promise<void> {
  const sha256 = toHex(await crypto.subtle.digest('SHA-256', data));
  channel.send(JSON.stringify({ type: 'start', ...info, size: data.byteLength, sha256 }));
  channel.bufferedAmountLowThreshold = BUFFER_LIMIT / 2;
  for (let offset = 0; offset < data.byteLength; offset += CHUNK) {
    if (channel.bufferedAmount > BUFFER_LIMIT) await waitFor(channel, 'bufferedamountlow', () => true);
    channel.send(data.slice(offset, offset + CHUNK));
  }
  let saved = false;
  const reply = waitFor(channel, 'message', (event) => {
    const raw = (event as MessageEvent).data;
    if (typeof raw !== 'string') return false;
    const message = JSON.parse(raw);
    saved = message.ok === true;
    return message.type === 'ack' && message.id === info.id;
  });
  channel.send(JSON.stringify({ type: 'end', id: info.id }));
  await reply;
  if (!saved) throw new Error('The receiver could not save the file.');
}

/** Set channel.binaryType to "arraybuffer" before using this. */
export function receiveFiles(channel: Channel, save: (info: FileInfo, data: ArrayBuffer) => Promise<void>): void {
  let current: (FileInfo & { sha256: string; bytes: Uint8Array<ArrayBuffer>; received: number }) | null = null;
  let queue = Promise.resolve();

  const handle = async (raw: string | ArrayBuffer) => {
    if (typeof raw !== 'string') {
      if (!current) return;
      if (current.received + raw.byteLength > current.bytes.length) { current = null; return; }
      current.bytes.set(new Uint8Array(raw), current.received);
      current.received += raw.byteLength;
      return;
    }
    const message = JSON.parse(raw);
    if (message.type === 'start') {
      const valid = typeof message.id === 'string' && TYPES.includes(message.mimeType) &&
        Number.isInteger(message.size) && message.size > 0 && message.size <= MAX_FILE_BYTES;
      current = valid
        ? { id: message.id, mimeType: message.mimeType, sha256: message.sha256, bytes: new Uint8Array(message.size), received: 0 }
        : null;
    } else if (message.type === 'end') {
      const file = current;
      current = null;
      let ok = false;
      if (file && file.id === message.id && file.received === file.bytes.length &&
          toHex(await crypto.subtle.digest('SHA-256', file.bytes)) === file.sha256) {
        ok = await save({ id: file.id, mimeType: file.mimeType }, file.bytes.buffer).then(() => true, () => false);
      }
      channel.send(JSON.stringify({ type: 'ack', id: message.id, ok }));
    }
  };

  channel.addEventListener('message', (event) => {
    queue = queue.then(() => handle((event as MessageEvent).data)).catch(() => { current = null; });
  });
}
