import { isAuthorizedEmisUrl } from '@formflow/field-mapping';
import { detectVisibleControls } from './detectors';
import type { ExtensionMessage } from '../messaging';

if (isAuthorizedEmisUrl(window.location.href)) {
  chrome.runtime.onMessage.addListener(
    (message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === 'EMIS_GET_STATUS') {
        const controls = detectVisibleControls(document);
        sendResponse({
          type: 'EMIS_STATUS_RESPONSE',
          authorized: true,
          url: window.location.href,
          detectedControls: controls.length
        });
      }
      return false;
    }
  );
}
