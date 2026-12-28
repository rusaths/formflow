import { isAuthorizedEmisUrl } from '@formflow/field-mapping';
import { detectActiveEmisSection, detectVisibleControls } from './detectors';
import { diagnoseSectionMappings } from './mappers';
import { applySectionToDom } from './fillers';
import type { ExtensionMessage } from '../messaging';

if (isAuthorizedEmisUrl(window.location.href)) {
  let lastSection = detectActiveEmisSection(document);

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === 'EMIS_GET_STATUS') {
      const controls = detectVisibleControls(document);
      sendResponse({
        type: 'EMIS_STATUS_RESPONSE',
        authorized: true,
        url: window.location.href,
        detectedControls: controls.length,
        detectedSection: detectActiveEmisSection(document),
        controls: controls.map(({ element: _el, ...info }) => info)
      });
      return false;
    }

    if (message.type === 'EMIS_DIAGNOSE_SECTION') {
      const controls = detectVisibleControls(document);
      const diagnostics = diagnoseSectionMappings(
        message.sectionId,
        controls,
        message.manualOverrides ?? {},
        document
      );
      sendResponse({
        type: 'EMIS_DIAGNOSE_RESPONSE',
        sectionId: message.sectionId,
        diagnostics,
        controls: controls.map(({ element: _el, ...info }) => info)
      });
      return false;
    }

    if (message.type === 'EMIS_APPLY_SECTION') {
      void applySectionToDom(message.sectionId, message.values, {
        manualOverrides: message.manualOverrides,
        allowOverwrite: message.allowOverwrite,
        root: document
      }).then((summary) => {
        sendResponse({ type: 'EMIS_APPLY_RESPONSE', summary });
      });
      return true; // keep async response channel open
    }

    return false;
  });

  // Notify Side Panel when the active EMIS section changes dynamically
  const observer = new MutationObserver(() => {
    const nextSection = detectActiveEmisSection(document);
    if (nextSection !== lastSection) {
      lastSection = nextSection;
      void chrome.runtime
        .sendMessage({
          type: 'EMIS_SECTION_CHANGED',
          detectedSection: nextSection,
          url: window.location.href
        } satisfies ExtensionMessage)
        .catch(() => {
          // Side panel may be closed
        });
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}
