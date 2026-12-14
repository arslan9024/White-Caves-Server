# scripts/deploy-verify.ps1 (< 350 lines | AEGIS V6.0 Production Guard)
$ErrorActionPreference = 'Stop'
$PrevCommit = git rev-parse HEAD
$HealthUrl = 'http://127.0.0.1:5001/api/aegis/health'

function Invoke-Rollback {
  param([string]$Reason)
  Write-Error "DEPLOY_ABORTED: $Reason. Rolling back to $PrevCommit..."
  git reset --hard $PrevCommit
  npm ci
  npm run build
  pm2 reload scripts/ecosystem.aegis.cjs --update-env
  exit 1
}

try {
  npm run typecheck
  npm run check:limits
  npm run check:topology
  npm test
  npm run build

  pm2 startOrReload scripts/ecosystem.aegis.cjs --update-env
  pm2 save

  $Healthy = $false
  for ($i = 1; $i -le 15; $i++) {
    Start-Sleep -Seconds 2
    try {
      $resp = Invoke-RestMethod -Uri $HealthUrl -Method Get -TimeoutSec 3
      if ($resp.status -eq 'HEALTHY' -or $resp.status -eq 'PASS') {
        $Healthy = $true
        break
      }
    } catch {
      Write-Host "Waiting for :5001 health ($i/15)..."
    }
  }

  if (-not $Healthy) {
    Invoke-Rollback -Reason 'Health endpoint failed to reach HEALTHY within 30s'
  }

  Write-Host 'AEGIS V6.0 Deploy Verified: :5001 + Aurora Gate + PM2 ONLINE.'
} catch {
  Invoke-Rollback -Reason $_.Exception.Message
}
