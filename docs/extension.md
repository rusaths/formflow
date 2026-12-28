# Chrome Extension (Manifest V3)

- Restricted via `host_permissions` and `content_scripts.matches` strictly to `https://sis.emis.moe.gov.lk/*`.
- Uses `chrome.sidePanel` for section-by-section review and application.
- Never clicks `Save as Draft`, `Submit for Approval`, or any final submission controls automatically.
- Never bypasses authentication, CAPTCHA, or access controls.
