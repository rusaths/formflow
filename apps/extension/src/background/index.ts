import { isAuthorizedEmisUrl } from '@formflow/field-mapping';

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) {
    return;
  }
  const authorized = isAuthorizedEmisUrl(tab.url);
  void chrome.action.setBadgeText({
    tabId,
    text: authorized ? 'EMIS' : ''
  });
  if (authorized) {
    void chrome.action.setBadgeBackgroundColor({ tabId, color: '#0B3B2B' });
  }
});
