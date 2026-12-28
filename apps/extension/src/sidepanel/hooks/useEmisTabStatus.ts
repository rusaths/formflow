import { useEffect, useState } from 'react';
import { isAuthorizedEmisUrl } from '@formflow/field-mapping';

export interface EmisTabStatus {
  authorized: boolean;
  url: string;
  detectedControls: number;
}

export function useEmisTabStatus(): EmisTabStatus {
  const [status, setStatus] = useState<EmisTabStatus>({
    authorized: false,
    url: '',
    detectedControls: 0
  });

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      const url = activeTab?.url ?? '';
      const authorized = isAuthorizedEmisUrl(url);
      setStatus({ authorized, url, detectedControls: 0 });

      if (authorized && activeTab?.id !== undefined) {
        chrome.tabs.sendMessage(activeTab.id, { type: 'EMIS_GET_STATUS' }, (resp) => {
          if (chrome.runtime.lastError || !resp) return;
          setStatus({
            authorized: Boolean(resp.authorized),
            url: String(resp.url ?? url),
            detectedControls: Number(resp.detectedControls ?? 0)
          });
        });
      }
    });
  }, []);

  return status;
}
