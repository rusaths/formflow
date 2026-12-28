import crypto from 'node:crypto';
import type { ConnectionState, DevicePairingSession } from '@formflow/shared-types';

export interface ServerPairingSession extends DevicePairingSession {
  desktopSecret: string;
  batchId: string | null;
  revoked: boolean;
}

export interface PairingProtocolMessage {
  type:
    | 'auth.desktop'
    | 'auth.mobile'
    | 'auth.ok'
    | 'auth.error'
    | 'peer.status'
    | 'page.transfer.start'
    | 'page.transfer.chunk'
    | 'page.transfer.complete'
    | 'page.transfer.progress'
    | 'page.transfer.ack'
    | 'heartbeat'
    | 'heartbeat.ack'
    | 'session.revoke'
    | 'error';
  sessionId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export function isPairingSessionExpired(session: DevicePairingSession, now = Date.now()): boolean {
  return new Date(session.expiresAt).getTime() <= now;
}

export function getConnectionLabel(state: ConnectionState): string {
  switch (state) {
    case 'connected':
      return 'Mobile Connected';
    case 'pairing':
      return 'Awaiting QR Pairing';
    case 'connecting':
      return 'Connecting';
    case 'reconnecting':
      return 'Reconnecting';
    case 'error':
      return 'Connection Error';
    default:
      return 'Disconnected';
  }
}

export function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export class PairingSessionRegistry {
  private readonly sessions = new Map<string, ServerPairingSession>();

  createSession(options: {
    desktopClientId: string;
    transportMode: 'lan' | 'relay';
    batchId?: string | null;
    ttlSeconds?: number;
  }): ServerPairingSession {
    const ttl = Math.max(60, options.ttlSeconds ?? 300);
    const session: ServerPairingSession = {
      sessionId: `pair_${crypto.randomBytes(8).toString('hex')}`,
      pairingToken: crypto.randomBytes(24).toString('base64url'),
      desktopSecret: crypto.randomBytes(24).toString('base64url'),
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      desktopClientId: options.desktopClientId,
      connectionState: 'pairing',
      transportMode: options.transportMode,
      batchId: options.batchId ?? null,
      revoked: false
    };
    this.sessions.set(session.sessionId, session);
    return session;
  }

  getSession(sessionId: string): ServerPairingSession | null {
    return this.sessions.get(sessionId) ?? null;
  }

  verifyDesktop(sessionId: string, desktopSecret: string): ServerPairingSession | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked) return null;
    if (!safeTokenEquals(session.desktopSecret, desktopSecret)) return null;
    return session;
  }

  verifyMobile(
    sessionId: string,
    pairingToken: string,
    deviceLabel?: string
  ): ServerPairingSession | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked || isPairingSessionExpired(session)) return null;
    if (!safeTokenEquals(session.pairingToken, pairingToken)) return null;
    session.mobileDeviceLabel = deviceLabel || 'Mobile Browser';
    session.connectionState = 'connected';
    // Extend active session window once authenticated
    session.expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    return session;
  }

  revokeSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.revoked = true;
    session.connectionState = 'disconnected';
    return true;
  }
}

export { attachRealtimeWebSocket, type PagePersister } from './wsServer';
