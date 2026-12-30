import { readSignal, writeSignal, type FirebaseConfig, type Invitation, type SignedInUser } from './pairing';
import { openSignal, sealSignal, type SignalRole } from './transfer';

// STUN only: some networks will not connect until a TURN relay is added.
const RTC: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PeerOptions { config: FirebaseConfig; user: SignedInUser; invitation: Invitation; peer: RTCPeerConnection }
export interface TurnSettings { url?: string; username?: string; credential?: string }
/** STUN always; a TURN relay too when all three settings are present. `url` may be a comma-separated list. */
export function createPeer(turn: TurnSettings = {}): RTCPeerConnection {
  const { url, username, credential } = turn;
  if (!url || !username || !credential) return new RTCPeerConnection(RTC);
  const urls = url.split(',').map((u) => u.trim());
  try {
    return new RTCPeerConnection({ iceServers: [...RTC.iceServers!, { urls, username, credential }] });
  } catch (error) {
    // A mistyped TURN address must not block pairing on the same network.
    console.warn('TURN settings ignored:', error);
    return new RTCPeerConnection(RTC);
  }
}

async function until<T>(peer: RTCPeerConnection, read: () => Promise<T | null | undefined> | T | null | undefined, ms = 60_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    if (peer.signalingState === 'closed') throw new Error('Cancelled.');
    const value = await read();
    if (value) return value;
  }
  throw new Error('Could not connect. The network may be blocking a direct connection.');
}

async function publish({ config, user, invitation, peer }: PeerOptions, role: SignalRole) {
  await peer.setLocalDescription();
  // Send one description containing all candidates; after 10 s send what we have.
  const limit = Date.now() + 10_000;
  await until(peer, () => peer.iceGatheringState === 'complete' || Date.now() > limit);
  const sealed = await sealSignal(invitation.secret, invitation.sessionId, role, peer.localDescription!.sdp);
  await writeSignal(config, user, invitation.sessionId, role, sealed);
}

async function accept({ config, user, invitation, peer }: PeerOptions, role: SignalRole) {
  const sealed = await until(peer, () => readSignal(config, user, invitation.sessionId, role));
  const sdp = await openSignal(invitation.secret, invitation.sessionId, role, sealed);
  await peer.setRemoteDescription({ type: role, sdp });
}

const opened = async (peer: RTCPeerConnection, channel: RTCDataChannel) => {
  channel.binaryType = 'arraybuffer';
  await until(peer, () => channel.readyState === 'open');
  return channel;
};

export async function connectDesktop(options: PeerOptions): Promise<RTCDataChannel> {
  const channel = options.peer.createDataChannel('formflow');
  await publish(options, 'offer');
  await accept(options, 'answer');
  return opened(options.peer, channel);
}

export async function connectScanner(options: PeerOptions): Promise<RTCDataChannel> {
  let channel: RTCDataChannel | undefined;
  options.peer.ondatachannel = (event) => { channel = event.channel; };
  await accept(options, 'offer');
  await publish(options, 'answer');
  return opened(options.peer, await until(options.peer, () => channel));
}

/** Pings the other side and reports once if it stops answering. Returns a stop function. */
export function heartbeat(channel: RTCDataChannel, onLost: () => void): () => void {
  let seen = Date.now();
  const onMessage = () => { seen = Date.now(); };
  const stop = () => {
    clearInterval(timer);
    channel.removeEventListener('message', onMessage);
  };
  const timer = setInterval(() => {
    if (channel.readyState !== 'open' || Date.now() - seen > 15_000) {
      stop();
      onLost();
    } else channel.send('{"type":"ping"}');
  }, 4000);
  channel.addEventListener('message', onMessage);
  return stop;
}
