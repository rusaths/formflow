# FormFlow Architecture

FormFlow is organised as a pnpm TypeScript monorepo separating the user-facing interfaces, shared domain packages, backend services, and the Chrome Extension:

- `apps/web` — Desktop administrative dashboard and `/mobile` camera scanner interface (React + Vite + Tailwind CSS).
- `apps/extension` — Chrome Manifest V3 extension with Chrome Side Panel and domain-restricted content scripts for `https://sis.emis.moe.gov.lk/`.
- `packages/shared-types` — Canonical TypeScript interfaces for records, batches, confidence metadata, and pairing sessions.
- `packages/form-schema` — Section definitions and field structures aligned with `Student_Admission_Form_v5.pdf`.
- `packages/validation` — Zod schemas and Sri Lankan NIC/telephone/date normalisers.
- `packages/field-mapping` — EMIS control definitions, authorized-origin guards, and dependent dropdown chains.
- `packages/shared-utils` — Pure ID, confidence classification, date formatting, and log redaction helpers.
- `services/*` — Server-side API, realtime QR pairing/WebSocket relay, replaceable handwriting OCR adapter, and AI structured extraction adapter.
