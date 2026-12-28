import { useEffect, useState } from 'react';

export interface ApiHealthStatus {
  status: 'checking' | 'online' | 'offline';
  ocrProvider?: string;
  aiProvider?: string;
}

export function useApiHealth(): ApiHealthStatus {
  const [health, setHealth] = useState<ApiHealthStatus>({ status: 'checking' });

  useEffect(() => {
    const baseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';
    let cancelled = false;

    fetch(`${baseUrl}/health`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Health check failed');
        return (await res.json()) as { ocrProvider?: string; aiProvider?: string };
      })
      .then((data) => {
        if (!cancelled) {
          setHealth({
            status: 'online',
            ocrProvider: data.ocrProvider,
            aiProvider: data.aiProvider
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHealth({ status: 'offline' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return health;
}
