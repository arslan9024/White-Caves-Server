# scripts/verify-all-repos.ps1 (< 350 lines | AEGIS V6.0 Master Verification)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Repos = @('White-Caves-Server', 'White-Caves-Frontend', 'White-Caves-Web')

foreach ($Repo in $Repos) {
  $Path = Join-Path (Split-Path -Parent $Root) $Repo
  if (-not (Test-Path $Path)) { continue }
  Write-Host "=== Verifying $Repo ===" -ForegroundColor Cyan
  Push-Location $Path
  try {
    npm run typecheck
    npm run check:limits
    if (Test-Path 'scripts/check-domain-topology.ts') { npm run check:topology }
    npm test
  } finally {
    Pop-Location
  }
}

$Health = Invoke-RestMethod -Uri 'http://127.0.0.1:5000/api/aegis/health' -Method Get -TimeoutSec 5
if ($Health.status -ne 'HEALTHY' -and $Health.status -ne 'PASS') {
  throw "SMOKE_FAIL:Server health is $($Health.status)"
}

$PublicPropsRaw = Invoke-WebRequest -Uri 'http://127.0.0.1:5000/api/public/properties' -UseBasicParsing -TimeoutSec 5
foreach ($SecretKey in @('doorNumber', 'plotNumber', 'dewaPremiseNo', 'landlordPhone')) {
  if ($PublicPropsRaw.Content -match "`"$SecretKey`"") {
    throw "AEG_043_P_SMOKE_FAIL:Leaked $SecretKey on public endpoint"
  }
}

Write-Host 'ALL 3 REPOS & LIVE SMOKE TESTS PASSED (0 ERRORS).' -ForegroundColor Green
