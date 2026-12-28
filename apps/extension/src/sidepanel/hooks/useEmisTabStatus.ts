import { useCallback, useEffect, useState } from 'react';
import type { SectionId } from '@formflow/shared-types';
import { isAuthorizedEmisUrl } from '@formflow/field-mapping';
import type {
  ControlDiagnosticInfo,
  ExtensionMessage,
  FieldDiagnostic,
  SectionApplySummary
} from '../../messaging';

export interface EmisTabStatus {
  tabId: number | null;
  authorized: boolean;
  url: string;
  detectedControls: number;
  detectedSection: SectionId | null;
  controls: ControlDiagnosticInfo[];
}

export function useEmisTabStatus() {
  const [status, setStatus] = useState<EmisTabStatus>({
    tabId: null,
    authorized: false,
    url: '',
    detectedControls: 0,
    detectedSection: null,
    controls: []
  });

  const refreshStatus = useCallback(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      const tabId = activeTab?.id ?? null;
      const url = activeTab?.url ?? '';
      const authorized = isAuthorizedEmisUrl(url);
      setStatus((prev) => ({
        ...prev,
        tabId,
        authorized,
        url
      }));

      if (authorized && tabId !== null) {
        chrome.tabs.sendMessage(tabId, { type: 'EMIS_GET_STATUS' } satisfies ExtensionMessage, (resp) => {
          if (chrome.runtime.lastError || !resp) return;
          setStatus({
            tabId,
            authorized: Boolean(resp.authorized),
            url: String(resp.url ?? url),
            detectedControls: Number(resp.detectedControls ?? 0),
            detectedSection: (resp.detectedSection as SectionId | null) ?? null,
            controls: Array.isArray(resp.controls) ? (resp.controls as ControlDiagnosticInfo[]) : []
          });
        });
      }
    });
  }, []);

  useEffect(() => {
    refreshStatus();
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

    const listener = (message: ExtensionMessage) => {
      if (message.type === 'EMIS_SECTION_CHANGED') {
        setStatus((prev) => ({
          ...prev,
          detectedSection: message.detectedSection,
          url: message.url
        }));
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [refreshStatus]);

  const diagnoseSection = useCallback(
    async (
      sectionId: SectionId,
      manualOverrides: Record<string, string>
    ): Promise<{ diagnostics: FieldDiagnostic[]; controls: ControlDiagnosticInfo[] } | null> => {
      if (!status.authorized || status.tabId === null || typeof chrome === 'undefined') {
        return null;
      }
      return new Promise((resolve) => {
        chrome.tabs.sendMessage(
          status.tabId!,
          { type: 'EMIS_DIAGNOSE_SECTION', sectionId, manualOverrides } satisfies ExtensionMessage,
          (resp) => {
            if (chrome.runtime.lastError || !resp) {
              resolve(null);
              return;
            }
            resolve({
              diagnostics: (resp.diagnostics as FieldDiagnostic[]) ?? [],
              controls: (resp.controls as ControlDiagnosticInfo[]) ?? []
            });
          }
        );
      });
    },
    [status.authorized, status.tabId]
  );

  const applySection = useCallback(
    async (
      sectionId: SectionId,
      values: Record<string, string | boolean | null>,
      manualOverrides: Record<string, string>,
      allowOverwrite: boolean
    ): Promise<SectionApplySummary | null> => {
      if (!status.authorized || status.tabId === null || typeof chrome === 'undefined') {
        return null;
      }
      return new Promise((resolve) => {
        chrome.tabs.sendMessage(
          status.tabId!,
          {
            type: 'EMIS_APPLY_SECTION',
            sectionId,
            values,
            manualOverrides,
            allowOverwrite
          } satisfies ExtensionMessage,
          (resp) => {
            if (chrome.runtime.lastError || !resp?.summary) {
              resolve(null);
              return;
            }
            resolve(resp.summary as SectionApplySummary);
          }
        );
      });
    },
    [status.authorized, status.tabId]
  );

  return { status, refreshStatus, diagnoseSection, applySection };
}
