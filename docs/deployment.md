# FormFlow Deployment & Operations Guide

## 1. Security & Secrets Checklist

1. Copy `.env.example` to `.env` on the backend host only. Never commit `.env`.
2. Generate a strong `SESSION_SECRET` (`openssl rand -base64 32`).
3. Keep all OCR and AI credentials strictly on the server:
   - `OCR_PROVIDER=azure-document-intelligence` + `AZURE_DOC_INTEL_ENDPOINT` + `AZURE_DOC_INTEL_KEY`, **or**
   - `OCR_PROVIDER=google-vision` + `GOOGLE_VISION_API_KEY`
4. Set `INSTITUTIONAL_AI_CONSENT=true` only after institutional approval to send student OCR text to `gemini` or `openai`. Otherwise keep `AI_PROVIDER=local-rule`.
5. Set `ENABLE_DEV_FIXTURES=false` in production.

---

## 2. HTTPS & Mobile Camera Requirement

Mobile browsers (`getUserMedia`) require a **secure context** (`https://` or `localhost`).
- For **Same Wi-Fi (LAN)** scanning from a mobile phone, terminate TLS via a reverse proxy (e.g. Caddy or Nginx) in front of `apps/web` and `services/api`, or use an HTTPS tunnel.
- For **Internet Relay** scanning, set `PUBLIC_WEB_URL=https://your-domain` and `PUBLIC_WS_URL=wss://your-domain/ws` in `.env`.

---

## 3. Production Build & Start

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm typecheck
corepack pnpm test
corepack pnpm -r build
```

Run the API server:
```bash
node services/api/dist/index.js
```

Serve `apps/web/dist` behind your HTTPS static server / reverse proxy and proxy `/api/*` and `/ws` to `http://127.0.0.1:4000`.

---

## 4. Chrome Extension Installation (Manifest V3)

1. Build `apps/extension/dist` via `corepack pnpm build:extension`.
2. Open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked** → select `apps/extension/dist`.
3. Sign in to `https://sis.emis.moe.gov.lk/` in Chrome.
4. Click the FormFlow extension icon to open the Side Panel, verify Desktop connection, and apply sections 1–5 one at a time.
5. Always review filled fields on the EMIS page and click Save/Submit manually.
