# Manual steps (Command Prompt)

## 0. Mulinma
- Parana Netlify site eke aththa student records thiyenam backup karanna. Eya public nam access nawaththanna.
- Backup wenakan main ekata merge karanna epa.
- GitHub repo eka Private karanna (Settings > General > Change visibility).

## 1. Install
    cd C:\Users\RUSATH\Desktop\FormFlow
    git status
(modified files thiyenam mulinma commit karanna)

    git checkout main
    git pull
    git checkout -b final
    tar -xf "%USERPROFILE%\Downloads\formflow-final.zip"
    cleanup.bat
    del cleanup.bat
    corepack pnpm install
    corepack pnpm typecheck
    corepack pnpm test
    corepack pnpm build

Tests 31 pass wenna one (ain karapu parana code eke tests nisa 49 idan adu wuna).

## 2. Commit and push
    git add -u
    git add FINAL-STEPS.md
    git commit -m "Remove old backend, add TURN support"
    git push -u origin final

## 3. Firebase
firebase\database.rules.json Console > Realtime Database > Rules ekata paste karala Publish. Passe:

    node --experimental-strip-types --env-file=apps/extension/.env.local scripts/check-pairing-rules.mjs

Okkoma PASS wenna one.

## 4. Netlify (aluth site ekak)
GitHub repo eka import karanna. Branch: final. Package directory: apps/web.
Build/publish settings apps/web/netlify.toml eken enawa.
Environment variables: VITE_FIREBASE_API_KEY, VITE_FIREBASE_DATABASE_URL.

## 5. TURN (mobile data walata)
TURN provider account ekak hadala usage limit ekak danna. Netlify environment variables saha apps\extension\.env.local dekatama:
VITE_TURN_URL, VITE_TURN_USERNAME, VITE_TURN_CREDENTIAL
Meka scanner page eke code eke penenawa, ehema nisa limit eka wadagath. Netlify eke aye deploy karanna.

## 6. Extension
apps\extension\.env.local eke VITE_SCANNER_URL=https://YOUR-SITE.netlify.app/scanner.html
corepack pnpm build
chrome://extensions > Developer mode > Load unpacked > apps\extension\dist (nathnam Reload).

## 7. Test (boru data witharak)
QR pair > Wi-Fi eken page yawanna > mobile data eken yawanna > OCR (printed English)
> fields save > side panel eke record > EMIS fill (submit karanna epa) > export/import.
