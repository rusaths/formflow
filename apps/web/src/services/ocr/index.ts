export interface WebOcrClientConfig {
  apiBaseUrl: string;
}

export function getWebOcrConfig(): WebOcrClientConfig {
  return {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'
  };
}
