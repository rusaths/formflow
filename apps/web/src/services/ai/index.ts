export interface WebAiExtractionConfig {
  apiBaseUrl: string;
}

export function getWebAiConfig(): WebAiExtractionConfig {
  return {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'
  };
}
