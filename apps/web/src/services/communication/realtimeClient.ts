import type { ConnectionState } from '@formflow/shared-types';

export interface NetworkInfoResponse {
  lanIps: string[];
  apiPort: number;
  publicWebUrl: string | null;
  publicWsUrl: string | null;
}

export interface CreatedPairingSession {
  sessionId: string;
  pairingToken: string;
  desktopSecret: string;
  expiresAt: string;
  transportMode: 'lan' | 'relay';
  batchId: string | null;
}

export interface TransferProgressInfo {
  transferId: string;
  studentGroupId: string;
  pageNumber: number;
  totalPages: number;
  progress: number;
}

export interface TransferCompleteInfo {
  transferId: string;
  studentGroupId: string;
  studentId: string;
  pageId: string;
  pageNumber: number;
  totalPages: number;
  blurScore: number | null;
}

export interface DesktopRealtimeCallbacks {
  onStateChange: (state: ConnectionState, deviceLabel?: string | null) => void;
  onProgress: (info: TransferProgressInfo) => void;
  onPageComplete: (info: TransferCompleteInfo) => void;
  onError: (message: string) => void;
}

export interface MobileRealtimeCallbacks {
  onStateChange: (state: ConnectionState) => void;
  onAck: (payload: {
    transferId: string;
    studentGroupId: string;
    studentId: string;
    pageId: string;
    pageNumber: number;
  }) => void;
  onRevoked: () => void;
  onError: (message: string) => void;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';
const DEFAULT_WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws';

export async function fetchNetworkInfo(): Promise<NetworkInfoResponse> {
  const res = await fetch(`${API_BASE}/api/network-info`);
  if (!res.ok) {
    throw new Error('Unable to inspect server network addresses');
  }
  return (await res.json()) as NetworkInfoResponse;
}

export async function createPairingSession(options: {
  transportMode: 'lan' | 'relay';
  batchId: string | null;
}): Promise<CreatedPairingSession> {
  const res = await fetch(`${API_BASE}/api/pairing/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      desktopClientId: 'desktop-dashboard',
      transportMode: options.transportMode,
      batchId: options.batchId
    })
  });
  if (!res.ok) {
    throw new Error('Failed to create pairing session');
  }
  const data = (await res.json()) as { session: CreatedPairingSession };
  return data.session;
}

export async function revokePairingSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/pairing/sessions/${sessionId}`, { method: 'DELETE' });
}

export function buildMobilePairingUrl(params: {
  sessionId: string;
  pairingToken: string;
  transportMode: 'lan' | 'relay';
  lanIp?: string;
  apiPort?: number;
  publicWebUrl?: string | null;
  publicWsUrl?: string | null;
}): string {
  const currentPort = typeof window !== 'undefined' ? window.location.port || '5173' : '5173';
  const currentProto = typeof window !== 'undefined' ? window.location.protocol : 'http:';

  let webOrigin: string;
  let wsUrl: string;

  if (params.transportMode === 'relay') {
    webOrigin =
      params.publicWebUrl ||
      (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');
    wsUrl =
      params.publicWsUrl ||
      DEFAULT_WS_URL;
  } else {
    const host =
      params.lanIp ||
      (typeof window !== 'undefined' ? window.location.hostname : 'localhost');
    webOrigin = `${currentProto}//${host}:${currentPort}`;
    const wsProto = currentProto === 'https:' ? 'wss:' : 'ws:';
    wsUrl = `${wsProto}//${host}:${params.apiPort ?? 4000}/ws`;
  }

  const rawOrigin = params.publicWebUrl || webOrigin;
  const cleanOrigin = String(rawOrigin)
    .trim()
    .replace(/^\[|\]$/g, '');

  const url = new URL('/scanner.html', cleanOrigin);
  url.searchParams.set('session', params.sessionId);
  url.searchParams.set('token', params.pairingToken);
  url.searchParams.set('ws', wsUrl);
  return url.toString();
}

export class DesktopPairingClient {
  private ws: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedManually = false;
  private attempt = 0;

  constructor(
    private readonly sessionId: string,
    private readonly desktopSecret: string,
    private readonly wsUrl: string,
    private readonly callbacks: DesktopRealtimeCallbacks
  ) { }

  connect(): void {
    this.closedManually = false;
    this.callbacks.onStateChange('connecting');
    const ws = new WebSocket(this.wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      ws.send(
        JSON.stringify({
          type: 'auth.desktop',
          sessionId: this.sessionId,
          timestamp: new Date().toISOString(),
          payload: { desktopSecret: this.desktopSecret }
        })
      );
      this.startHeartbeat();
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          type: string;
          payload: Record<string, unknown>;
        };
        if (msg.type === 'auth.ok') {
          const mobileConnected = Boolean(msg.payload.mobileConnected);
          this.callbacks.onStateChange(
            mobileConnected ? 'connected' : 'pairing',
            (msg.payload.mobileDeviceLabel as string | null) ?? null
          );
        } else if (msg.type === 'peer.status') {
          const state = (msg.payload.connectionState as ConnectionState) ?? 'pairing';
          this.callbacks.onStateChange(
            state === 'connected' ? 'connected' : 'pairing',
            (msg.payload.mobileDeviceLabel as string | null) ?? null
          );
        } else if (msg.type === 'page.transfer.progress') {
          this.callbacks.onProgress(msg.payload as unknown as TransferProgressInfo);
        } else if (msg.type === 'page.transfer.complete') {
          this.callbacks.onPageComplete(msg.payload as unknown as TransferCompleteInfo);
        } else if (msg.type === 'auth.error' || msg.type === 'error') {
          this.callbacks.onError(String(msg.payload.message ?? 'WebSocket error'));
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      if (this.closedManually) {
        this.callbacks.onStateChange('disconnected');
        return;
      }
      this.attempt += 1;
      const delay = Math.min(15000, 1000 * 2 ** Math.min(4, this.attempt - 1));
      this.callbacks.onStateChange('reconnecting');
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };

    ws.onerror = () => {
      this.callbacks.onError('Realtime connection interrupted; retrying...');
    };
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopHeartbeat();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'session.revoke',
          sessionId: this.sessionId,
          timestamp: new Date().toISOString(),
          payload: {}
        })
      );
    }
    this.ws?.close();
    this.ws = null;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'heartbeat',
            sessionId: this.sessionId,
            timestamp: new Date().toISOString(),
            payload: {}
          })
        );
      }
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

export class MobilePairingClient {
  private ws: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedManually = false;
  private attempt = 0;
  private pendingAcks = new Map<
    string,
    { resolve: (val: TransferCompleteInfo) => void; reject: (err: Error) => void }
  >();

  constructor(
    private readonly sessionId: string,
    private readonly pairingToken: string,
    private readonly wsUrl: string,
    private readonly deviceLabel: string,
    private readonly callbacks: MobileRealtimeCallbacks
  ) { }

  connect(): void {
    this.closedManually = false;
    this.callbacks.onStateChange('connecting');
    const ws = new WebSocket(this.wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      ws.send(
        JSON.stringify({
          type: 'auth.mobile',
          sessionId: this.sessionId,
          timestamp: new Date().toISOString(),
          payload: {
            pairingToken: this.pairingToken,
            deviceLabel: this.deviceLabel
          }
        })
      );
      this.startHeartbeat();
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          type: string;
          payload: Record<string, unknown>;
        };
        if (msg.type === 'auth.ok') {
          this.callbacks.onStateChange('connected');
        } else if (msg.type === 'page.transfer.ack') {
          const info = msg.payload as unknown as TransferCompleteInfo;
          this.callbacks.onAck(info);
          const pending = this.pendingAcks.get(info.transferId);
          if (pending) {
            this.pendingAcks.delete(info.transferId);
            pending.resolve(info);
          }
        } else if (msg.type === 'session.revoke') {
          this.closedManually = true;
          this.callbacks.onRevoked();
        } else if (msg.type === 'auth.error' || msg.type === 'error') {
          const message = String(msg.payload.message ?? 'Authentication failed');
          if (msg.type === 'auth.error') {
            this.closedManually = true;
            this.callbacks.onStateChange('error');
          }
          this.callbacks.onError(message);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      if (this.closedManually) {
        this.callbacks.onStateChange('disconnected');
        return;
      }
      this.attempt += 1;
      const delay = Math.min(15000, 1000 * 2 ** Math.min(4, this.attempt - 1));
      this.callbacks.onStateChange('reconnecting');
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };

    ws.onerror = () => {
      this.callbacks.onError('Connection dropped; attempting to reconnect...');
    };
  }

  async sendPage(input: {
    studentGroupId: string;
    pageNumber: number;
    totalPages: number;
    mimeType: 'image/jpeg' | 'image/png';
    dataUrl: string;
    blurScore?: number;
    onProgress?: (percent: number) => void;
  }): Promise<TransferCompleteInfo> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to desktop session');
    }
    const base64Data = input.dataUrl.includes(',') ? input.dataUrl.split(',')[1]! : input.dataUrl;
    const chunkSize = 32768;
    const totalChunks = Math.max(1, Math.ceil(base64Data.length / chunkSize));
    const transferId = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    const ackPromise = new Promise<TransferCompleteInfo>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingAcks.delete(transferId);
        reject(new Error('Transfer acknowledgement timed out'));
      }, 30000);
      this.pendingAcks.set(transferId, {
        resolve: (val) => {
          clearTimeout(timeout);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        }
      });
    });

    this.ws.send(
      JSON.stringify({
        type: 'page.transfer.start',
        sessionId: this.sessionId,
        timestamp: new Date().toISOString(),
        payload: {
          transferId,
          studentGroupId: input.studentGroupId,
          pageNumber: input.pageNumber,
          totalPages: input.totalPages,
          mimeType: input.mimeType,
          totalChunks,
          blurScore: input.blurScore
        }
      })
    );

    for (let i = 0; i < totalChunks; i++) {
      const slice = base64Data.slice(i * chunkSize, (i + 1) * chunkSize);
      this.ws.send(
        JSON.stringify({
          type: 'page.transfer.chunk',
          sessionId: this.sessionId,
          timestamp: new Date().toISOString(),
          payload: {
            transferId,
            chunkIndex: i,
            totalChunks,
            data: slice
          }
        })
      );
      input.onProgress?.(Math.round(((i + 1) / totalChunks) * 100));
    }

    this.ws.send(
      JSON.stringify({
        type: 'page.transfer.complete',
        sessionId: this.sessionId,
        timestamp: new Date().toISOString(),
        payload: { transferId }
      })
    );

    return ackPromise;
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopHeartbeat();
    this.ws?.close();
    this.ws = null;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'heartbeat',
            sessionId: this.sessionId,
            timestamp: new Date().toISOString(),
            payload: {}
          })
        );
      }
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
