import type http from 'node:http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import type { PairingProtocolMessage, PairingSessionRegistry } from './index';

export interface PersistedTransferResult {
  studentId: string;
  pageId: string;
  pageNumber: number;
}

export type PagePersister = (input: {
  sessionId: string;
  studentGroupId: string;
  batchId: string | null;
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  base64Data: string;
  blurScore?: number;
}) => PersistedTransferResult | Promise<PersistedTransferResult>;

export interface RealtimeServerOptions {
  /** Optional origin allowlist predicate checked during the HTTP upgrade handshake. */
  isOriginAllowed?: (origin: string | undefined) => boolean;
}

interface AuthenticatedClient {
  role: 'desktop' | 'mobile';
  sessionId: string;
  ws: WebSocket;
}

interface PendingTransfer {
  sessionId: string;
  studentGroupId: string;
  batchId: string | null;
  pageNumber: number;
  totalPages: number;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  totalChunks: number;
  chunks: string[];
  blurScore?: number;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const MAX_CHUNKS_PER_TRANSFER = 1024;
const MAX_TRANSFER_ID_LENGTH = 128;

function sendMsg(ws: WebSocket, msg: PairingProtocolMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function isValidProtocolEnvelope(value: unknown): value is PairingProtocolMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.type === 'string' &&
    obj.type.length > 0 &&
    typeof obj.sessionId === 'string' &&
    Boolean(obj.payload) &&
    typeof obj.payload === 'object' &&
    !Array.isArray(obj.payload)
  );
}

export function attachRealtimeWebSocket(
  server: http.Server,
  registry: PairingSessionRegistry,
  persistPage: PagePersister,
  options: RealtimeServerOptions = {}
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 10 * 1024 * 1024 });
  const clientsBySession = new Map<
    string,
    { desktop?: AuthenticatedClient; mobile?: AuthenticatedClient }
  >();
  const pendingTransfers = new Map<string, PendingTransfer>();
  const groupToStudentId = new Map<string, string>();

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
    if (url.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (options.isOriginAllowed && !options.isOriginAllowed(request.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    let client: AuthenticatedClient | null = null;

    const authTimeout = setTimeout(() => {
      if (!client) {
        sendMsg(ws, {
          type: 'auth.error',
          sessionId: '',
          timestamp: new Date().toISOString(),
          payload: { code: 'AUTH_TIMEOUT', message: 'Authentication required within 10s' }
        });
        ws.close(4001, 'Authentication timeout');
      }
    }, 10000);

    ws.on('message', (raw: RawData) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString('utf-8')) as unknown;
      } catch {
        sendMsg(ws, {
          type: 'error',
          sessionId: client?.sessionId ?? '',
          timestamp: new Date().toISOString(),
          payload: { message: 'Malformed JSON frame' }
        });
        return;
      }

      if (!isValidProtocolEnvelope(parsed)) {
        sendMsg(ws, {
          type: 'error',
          sessionId: client?.sessionId ?? '',
          timestamp: new Date().toISOString(),
          payload: { code: 'INVALID_MESSAGE', message: 'Invalid WebSocket message structure' }
        });
        return;
      }

      const msg = parsed;

      if (!client) {
        if (msg.type === 'auth.desktop') {
          const secret = typeof msg.payload.desktopSecret === 'string' ? msg.payload.desktopSecret : '';
          const session = registry.verifyDesktop(msg.sessionId, secret);
          if (!session) {
            sendMsg(ws, {
              type: 'auth.error',
              sessionId: msg.sessionId,
              timestamp: new Date().toISOString(),
              payload: { code: 'UNAUTHORIZED', message: 'Invalid desktop session credentials' }
            });
            ws.close(4003, 'Unauthorized');
            return;
          }
          clearTimeout(authTimeout);
          client = { role: 'desktop', sessionId: session.sessionId, ws };
          const room = clientsBySession.get(session.sessionId) ?? {};
          room.desktop = client;
          clientsBySession.set(session.sessionId, room);
          sendMsg(ws, {
            type: 'auth.ok',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              role: 'desktop',
              mobileConnected: Boolean(room.mobile && room.mobile.ws.readyState === WebSocket.OPEN),
              mobileDeviceLabel: session.mobileDeviceLabel ?? null
            }
          });
          return;
        }

        if (msg.type === 'auth.mobile') {
          const token = typeof msg.payload.pairingToken === 'string' ? msg.payload.pairingToken : '';
          const deviceLabel =
            typeof msg.payload.deviceLabel === 'string'
              ? msg.payload.deviceLabel.slice(0, 80)
              : 'Mobile Camera';
          const session = registry.verifyMobile(msg.sessionId, token, deviceLabel);
          if (!session) {
            sendMsg(ws, {
              type: 'auth.error',
              sessionId: msg.sessionId,
              timestamp: new Date().toISOString(),
              payload: { code: 'UNAUTHORIZED', message: 'Invalid or expired pairing token' }
            });
            ws.close(4003, 'Unauthorized');
            return;
          }
          clearTimeout(authTimeout);
          client = { role: 'mobile', sessionId: session.sessionId, ws };
          const room = clientsBySession.get(session.sessionId) ?? {};
          room.mobile = client;
          clientsBySession.set(session.sessionId, room);

          sendMsg(ws, {
            type: 'auth.ok',
            sessionId: session.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              role: 'mobile',
              batchId: session.batchId,
              desktopConnected: Boolean(room.desktop && room.desktop.ws.readyState === WebSocket.OPEN)
            }
          });

          if (room.desktop) {
            sendMsg(room.desktop.ws, {
              type: 'peer.status',
              sessionId: session.sessionId,
              timestamp: new Date().toISOString(),
              payload: {
                connectionState: 'connected',
                mobileDeviceLabel: session.mobileDeviceLabel
              }
            });
          }
          return;
        }

        // Reject any unauthenticated non-auth operation
        sendMsg(ws, {
          type: 'auth.error',
          sessionId: msg.sessionId,
          timestamp: new Date().toISOString(),
          payload: { code: 'UNAUTHENTICATED', message: 'Authenticate before sending data' }
        });
        ws.close(4001, 'Unauthenticated');
        return;
      }

      const session = registry.getSession(client.sessionId);
      if (!session || session.revoked) {
        sendMsg(ws, {
          type: 'auth.error',
          sessionId: client.sessionId,
          timestamp: new Date().toISOString(),
          payload: { code: 'SESSION_REVOKED', message: 'Pairing session is no longer active' }
        });
        ws.close(4003, 'Session revoked');
        return;
      }

      const room = clientsBySession.get(client.sessionId);

      if (msg.type === 'heartbeat') {
        sendMsg(ws, {
          type: 'heartbeat.ack',
          sessionId: client.sessionId,
          timestamp: new Date().toISOString(),
          payload: {}
        });
        return;
      }

      if (msg.type === 'session.revoke' && client.role === 'desktop') {
        registry.revokeSession(client.sessionId);
        if (room?.mobile) {
          sendMsg(room.mobile.ws, {
            type: 'session.revoke',
            sessionId: client.sessionId,
            timestamp: new Date().toISOString(),
            payload: { reason: 'Revoked by desktop operator' }
          });
          room.mobile.ws.close(4000, 'Session revoked');
        }
        return;
      }

      if (client.role === 'mobile' && msg.type === 'page.transfer.start') {
        const transferId = typeof msg.payload.transferId === 'string' ? msg.payload.transferId.trim() : '';
        const rawChunks = Number(msg.payload.totalChunks ?? 1);
        const mimeType = String(msg.payload.mimeType ?? 'image/jpeg');
        if (
          !transferId ||
          transferId.length > MAX_TRANSFER_ID_LENGTH ||
          !Number.isInteger(rawChunks) ||
          rawChunks < 1 ||
          rawChunks > MAX_CHUNKS_PER_TRANSFER ||
          !ALLOWED_MIME_TYPES.has(mimeType)
        ) {
          sendMsg(ws, {
            type: 'error',
            sessionId: client.sessionId,
            timestamp: new Date().toISOString(),
            payload: { code: 'INVALID_TRANSFER', message: 'Invalid transfer parameters' }
          });
          return;
        }

        const studentGroupId =
          typeof msg.payload.studentGroupId === 'string' && msg.payload.studentGroupId.trim()
            ? msg.payload.studentGroupId.trim().slice(0, 128)
            : 'default';
        const pageNumber = Math.max(1, Math.floor(Number(msg.payload.pageNumber ?? 1)) || 1);
        const totalPages = Math.max(pageNumber, Math.floor(Number(msg.payload.totalPages ?? pageNumber)) || pageNumber);
        const batchId =
          typeof msg.payload.batchId === 'string' ? msg.payload.batchId : session.batchId;
        const blurScore =
          typeof msg.payload.blurScore === 'number' && Number.isFinite(msg.payload.blurScore)
            ? msg.payload.blurScore
            : undefined;

        pendingTransfers.set(transferId, {
          sessionId: client.sessionId,
          studentGroupId,
          batchId,
          pageNumber,
          totalPages,
          mimeType: mimeType as PendingTransfer['mimeType'],
          totalChunks: rawChunks,
          chunks: new Array<string>(rawChunks).fill(''),
          blurScore
        });

        if (room?.desktop) {
          sendMsg(room.desktop.ws, {
            type: 'page.transfer.progress',
            sessionId: client.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId,
              studentGroupId,
              pageNumber,
              totalPages,
              progress: 0
            }
          });
        }
        return;
      }

      if (client.role === 'mobile' && msg.type === 'page.transfer.chunk') {
        const transferId = typeof msg.payload.transferId === 'string' ? msg.payload.transferId : '';
        const chunkIndex = Number(msg.payload.chunkIndex ?? -1);
        const data = typeof msg.payload.data === 'string' ? msg.payload.data : '';
        const transfer = pendingTransfers.get(transferId);
        if (!transfer || transfer.sessionId !== client.sessionId) return;
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= transfer.totalChunks) return;

        transfer.chunks[chunkIndex] = data;
        const receivedCount = transfer.chunks.filter((c) => c.length > 0).length;
        const progress = Math.round((receivedCount / transfer.totalChunks) * 100);

        if (room?.desktop) {
          sendMsg(room.desktop.ws, {
            type: 'page.transfer.progress',
            sessionId: client.sessionId,
            timestamp: new Date().toISOString(),
            payload: {
              transferId,
              studentGroupId: transfer.studentGroupId,
              pageNumber: transfer.pageNumber,
              totalPages: transfer.totalPages,
              progress
            }
          });
        }
        return;
      }

      if (client.role === 'mobile' && msg.type === 'page.transfer.complete') {
        const transferId = typeof msg.payload.transferId === 'string' ? msg.payload.transferId : '';
        const transfer = pendingTransfers.get(transferId);
        if (!transfer || transfer.sessionId !== client.sessionId) return;
        pendingTransfers.delete(transferId);

        const activeClient = client;
        const fullBase64 = transfer.chunks.join('');
        const groupKey = `${activeClient.sessionId}:${transfer.studentGroupId}`;
        const existingStudentId = groupToStudentId.get(groupKey);

        void Promise.resolve(
          persistPage({
            sessionId: activeClient.sessionId,
            studentGroupId: existingStudentId ?? transfer.studentGroupId,
            batchId: transfer.batchId,
            pageNumber: transfer.pageNumber,
            mimeType: transfer.mimeType,
            base64Data: fullBase64,
            blurScore: transfer.blurScore
          })
        )
          .then((persisted) => {
            groupToStudentId.set(groupKey, persisted.studentId);

            sendMsg(ws, {
              type: 'page.transfer.ack',
              sessionId: activeClient.sessionId,
              timestamp: new Date().toISOString(),
              payload: {
                transferId,
                studentGroupId: transfer.studentGroupId,
                studentId: persisted.studentId,
                pageId: persisted.pageId,
                pageNumber: persisted.pageNumber
              }
            });

            if (room?.desktop) {
              sendMsg(room.desktop.ws, {
                type: 'page.transfer.complete',
                sessionId: activeClient.sessionId,
                timestamp: new Date().toISOString(),
                payload: {
                  transferId,
                  studentGroupId: transfer.studentGroupId,
                  studentId: persisted.studentId,
                  pageId: persisted.pageId,
                  pageNumber: persisted.pageNumber,
                  totalPages: transfer.totalPages,
                  blurScore: transfer.blurScore ?? null
                }
              });
            }
          })
          .catch(() => {
            sendMsg(ws, {
              type: 'error',
              sessionId: activeClient.sessionId,
              timestamp: new Date().toISOString(),
              payload: {
                code: 'PERSIST_FAILED',
                transferId,
                message: 'Failed to persist scanned page'
              }
            });
          });
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!client) return;
      const room = clientsBySession.get(client.sessionId);
      if (!room) return;
      if (client.role === 'mobile' && room.mobile?.ws === ws) {
        room.mobile = undefined;
        const session = registry.getSession(client.sessionId);
        if (session && !session.revoked) {
          session.connectionState = 'pairing';
        }
        if (room.desktop) {
          sendMsg(room.desktop.ws, {
            type: 'peer.status',
            sessionId: client.sessionId,
            timestamp: new Date().toISOString(),
            payload: { connectionState: 'disconnected' }
          });
        }
      } else if (client.role === 'desktop' && room.desktop?.ws === ws) {
        room.desktop = undefined;
      }
    });
  });

  return wss;
}
