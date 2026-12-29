# Your manual steps

All commands are for Command Prompt, run in C:\Users\RUSATH\Desktop\FormFlow.

## 1. Before anything
- If your old Netlify site holds real records and is public, save a copy, then restrict or take it offline.

## 2. Install these files
    git status                  (commit anything outstanding first)
    tar -xf "%USERPROFILE%\Downloads\formflow-all.zip"
    corepack pnpm typecheck
    corepack pnpm test
    corepack pnpm build
    corepack pnpm --filter @formflow/web exec vite build -c vite.scanner.config.ts
Expect 45 tests in 21 files. Stop if anything fails.
Database rules: if the nine-line check below has not passed, paste firebase\database.rules.json into
Firebase > Realtime Database > Rules and Publish.
    node --experimental-strip-types --env-file=apps/extension/.env.local scripts/check-pairing-rules.mjs

## 3. Test on this computer (test paper only, no student documents)
1. corepack pnpm --filter @formflow/web dev
2. In apps\extension\.env.local add: VITE_SCANNER_URL=http://localhost:5173/scanner.html
3. corepack pnpm build, then reload the extension.
4. Pair scanner > Show QR code > Copy pairing link. Open the link in a new tab, allow the camera.
5. Capture two pages, Send pages, then open Student records in the dashboard
   (this ends the connection, which is expected).

## 4. Put the scanner on your phone (only if you want to deploy)
1. Run the scanner build command from step 2 again.
2. In Netlify, create a NEW site by dragging the folder apps\web\dist\scanner onto "Deploy manually".
3. Set VITE_SCANNER_URL=https://YOUR-SITE.netlify.app/scanner.html in apps\extension\.env.local.
4. corepack pnpm build, reload the extension, and scan the QR code with the phone.
The Firebase web settings are included in the published page; the database rules are what protect data.

## 5. Save your work
    git add apps packages tests scripts firebase MANUAL-STEPS.md
    git commit -m "Add phone scanner and received pages view"

## 6. Decisions needed for the rest
- OCR: on-device (poor on handwriting), a cloud provider with your key, or manual typing.
- TURN provider: needed for networks that block direct connections.

## Not built yet
- Installable PWA and offline support
- Full dashboard: student records, batches, review, diagnostics, retention controls
- Text recognition
- Side panel reading the new local storage and filling EMIS from it
- Automatic reconnection, one-session limit across tabs, leftover session cleanup
- Removal of the old backend (do NOT delete it or old data yet)
- Final security and end-to-end testing
