# FormFlow

**FormFlow** is an AI-powered student admission digitisation and data-entry automation system built for the Sri Lankan Ministry of Education's NEMIS/SIS portal (`https://sis.emis.moe.gov.lk/`).

> **Current Status:** **Phase 3 — Mobile Scanner** completed.

---

## Monorepo Structure

```text
formflow/
├── apps/
│   ├── web/            # React + Vite + Tailwind desktop dashboard & /mobile scanner UI
│   └── extension/      # Chrome Manifest V3 extension & Side Panel
├── packages/
│   ├── shared-types/   # Core domain types and status definitions
│   ├── form-schema/    # Full 7-section Student_Admission_Form_v5.pdf schema & Zod definitions
│   ├── validation/     # Section-by-section validators & Sri Lankan NIC/phone/date normalisers
│   ├── field-mapping/  # EMIS domain guards & dependent dropdown chains
│   └── shared-utils/   # Confidence classification, IDs, log redaction
├── services/
│   ├── api/            # Persistent file-backed HTTP CRUD API & private document storage
│   ├── realtime/       # QR pairing & WebSocket message contracts
│   ├── ocr-engine/     # Pluggable English handwriting OCR adapter interfaces
│   └── ai-extraction/  # Structured AI extraction adapter interfaces
├── docs/               # Architecture, OCR, extension, field mapping, security docs
└── tests/              # Unit, integration, and extension manifest tests
```

---

## Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0` (via `corepack pnpm` or global `pnpm`)

---

## Setup & Installation

1. Copy `.env.example` to `.env` and configure any local settings:

   ```bash
   cp .env.example .env
   ```

2. Install workspace dependencies:

   ```bash
   corepack pnpm install
   ```

---

## Running in Development

- **Start the Backend API Service (`http://127.0.0.1:4000`):**

  ```bash
  corepack pnpm dev:api
  ```

- **Start the Desktop Dashboard & Mobile UI (`http://localhost:5173` and `/mobile`):**

  ```bash
  corepack pnpm dev:web
  ```

---

## API Endpoints (Phase 2)

- `GET /health` — Service health and configured OCR/AI adapter IDs
- `GET /api/batches`, `POST /api/batches`, `PATCH /api/batches/:id`, `DELETE /api/batches/:id`
- `GET /api/batches/:id/export` — Export batch student records as JSON
- `GET /api/students`, `GET /api/students/:id`, `POST /api/students`, `PATCH /api/students/:id`, `DELETE /api/students/:id`
- `POST /api/students/move-batch` — Move one or more students between batches
- `POST /api/students/:id/pages`, `GET /api/students/:id/pages/:pageId/content`, `DELETE /api/students/:id/pages/:pageId`
- `POST /api/pairing/sessions`, `DELETE /api/pairing/sessions/:id` — Authenticated QR pairing sessions
- `GET /api/network-info` — Local LAN IP discovery & relay URL info for mobile QR pairing
- `WS /ws` — Authenticated WebSocket relay for chunked multi-page mobile-to-desktop image transfer
- `POST /api/dev/seed-fixtures` — Seeds synthetic test fixture records (only when `ENABLE_DEV_FIXTURES=true`)

---

## Testing & Verification

- **Run all tests (Vitest + React Testing Library + API integration):**

  ```bash
  corepack pnpm test
  ```

- **Run strict TypeScript checks across all workspaces:**

  ```bash
  corepack pnpm typecheck
  ```

- **Build all apps, packages, and services:**

  ```bash
  corepack pnpm build
  ```

---

## Loading the Chrome Extension (Manifest V3)

1. Build the extension bundle:

   ```bash
   corepack pnpm build:extension
   ```

2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `apps/extension/dist`.
5. Navigate to `https://sis.emis.moe.gov.lk/` and click the FormFlow toolbar icon to open the Side Panel.

---

## Development Roadmap

- [x] **Phase 1 — Project Foundation**: Monorepo, React/Vite/Tailwind web & mobile shells, shared packages, services scaffolds, Chrome MV3 extension + Side Panel shell, docs, and tests.
- [x] **Phase 2 — Dashboard and Data Model**: Full 7-section `Student_Admission_Form_v5.pdf` Zod & TypeScript data model, IndexedDB + file-backed API persistence, student & batch CRUD, 7-section record editor with live validation, PDF/image document import & preview, JSON export.
- [x] **Phase 3 — Mobile Scanner**: Rear-facing camera preview, manual & auto document capture, Sobel boundary detection, projective perspective correction, contrast enhancement, Laplacian blur detection, rotate/recapture/delete/replace, multi-page student grouping (Page 1, Page 2, extra pages), authenticated QR pairing, LAN & relay WebSocket transfer with reconnection and upload progress.
- [ ] **Phase 4 — OCR and AI Extraction**: Preprocessing pipeline, handwriting OCR adapters, checkbox/table recognition, strict JSON extraction with null/review marking.
- [ ] **Phase 5 — Review System**: Full editable student review interface with original OCR vs corrected values, confidence indicators, guardian & sibling editors.
- [ ] **Phase 6 — Chrome Extension**: Live EMIS DOM detector, mapper, dependent dropdown state machine (`Province -> District -> DS -> GN`), controlled-component filler, post-fill verification.
- [ ] **Phase 7 — Integration**: End-to-end mobile -> desktop -> extension sync and section-by-section application workflow.
- [ ] **Phase 8 — Testing & Refinement**: OCR benchmarking with handwritten samples, E2E verification, reconnection resilience, deployment guide.
