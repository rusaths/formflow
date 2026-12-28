# Security & Privacy Controls

- **Server-side secrets**: OCR and AI API keys live exclusively in server environment variables and are never bundled into `apps/web` or `apps/extension`.
- **Authenticated pairing**: Mobile scanner sessions require time-limited QR pairing tokens before transferring student form images.
- **Institutional AI consent**: Third-party cloud AI extraction is gated behind `INSTITUTIONAL_AI_CONSENT`.
- **Log hygiene**: Student personal data is redacted from operational logs via `redactForLog`.
- **User-controlled deletion & retention**: Retention period is configurable (`DATA_RETENTION_DAYS`), with explicit record deletion controls.
