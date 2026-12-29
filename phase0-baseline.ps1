# Run from the FormFlow folder. Backs it up, then records the current baseline.
$ErrorActionPreference = 'Stop'
if (-not (Test-Path 'pnpm-workspace.yaml')) { throw 'Run this from the FormFlow folder.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path (Split-Path (Get-Location) -Parent) "FormFlow-backup-$stamp"

# 1. Full private copy, including .env and .data (node_modules skipped)
robocopy . "$backup\files" /E /XD node_modules dist /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'Folder backup failed.' }

# 2. Git history bundle
if (Test-Path '.git') {
  git bundle create "$backup\history.bundle" --all
  if ($LASTEXITCODE -ne 0) { throw 'Git bundle failed.' }
  git bundle verify "$backup\history.bundle"
  if ($LASTEXITCODE -ne 0) { throw 'Git bundle verification failed.' }
}

# 3. Baseline: keep going after failures so every result is recorded
New-Item -ItemType Directory -Force migration-logs | Out-Null
$steps = [ordered]@{
  install   = 'corepack pnpm install --frozen-lockfile'
  typecheck = 'corepack pnpm typecheck'
  test      = 'corepack pnpm test'
  build     = 'corepack pnpm build'
}
$summary = foreach ($name in $steps.Keys) {
  cmd /c "$($steps[$name]) > migration-logs\$name.log 2>&1"
  "$name exit=$LASTEXITCODE"
}
$summary | Set-Content migration-logs\summary.txt
$summary
Write-Host "Backup: $backup (private - do not upload or commit it)"
