import type { ConnectionState } from '@formflow/shared-types';

export interface RealtimeClientDescriptor {
  wsUrl: string;
  state: ConnectionState;
}

export function getRealtimeDescriptor(): RealtimeClientDescriptor {
  return {
    wsUrl: import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws',
    state: 'disconnected'
  };
}

export * from './realtimeClient';
