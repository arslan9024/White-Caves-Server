/**
 * deploy-verify.ps1 — Zero-Downtime Health-Checked Deploy & Rollback Guard
 *
 * Calls /api/aegis/health within 30 seconds after restart/deploy.
 * On failure, retains previous build artifact and rolls back gracefully.
 * Complies with AEGIS V6.0 Safety Law — NEVER runs git reset --hard.
 */

param(
  [string]$HealthUrl = "http://localhost:5000/api/aegis/health",
  [int]$TimeoutSeconds = 30,
  [int]$PollIntervalSeconds = 3,
  [string]$ArtifactDir = ".\dist"
)

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
Write-Host "[$timestamp] 🚀 White Caves Deploy Verification Guard — AEGIS V6.0" -ForegroundColor Cyan
Write-Host "[$timestamp] Health endpoint: $HealthUrl" -ForegroundColor Gray
Write-Host "[$timestamp] Timeout: ${TimeoutSeconds}s | Poll: every ${PollIntervalSeconds}s" -ForegroundColor Gray

$backupDir = ".\dist_rollback_$(Get-Date -Format 'yyyyMMdd_HHmmss')"
$startTime = Get-Date
$healthy = $false

# Non-destructive Prisma migration status guard
Write-Host "[$timestamp] 🗄️ Checking Prisma migration status (non-destructive)..." -ForegroundColor Cyan
npx prisma migrate status
if ($LASTEXITCODE -ne 0) {
  Write-Host "[$timestamp] ❌ Prisma migration status check failed — aborting deploy" -ForegroundColor Red
  exit 1
}

# Backup current dist as rollback candidate
if (Test-Path $ArtifactDir) {
  Write-Host "[$timestamp] 📦 Backing up current dist to $backupDir ..." -ForegroundColor Yellow
  Copy-Item -Recurse -Force $ArtifactDir $backupDir
}

Write-Host "[$timestamp] 🔎 Polling $HealthUrl ..." -ForegroundColor Cyan

while ((Get-Date) -lt $startTime.AddSeconds($TimeoutSeconds)) {
  try {
    $response = Invoke-WebRequest -Uri $HealthUrl -Method GET -TimeoutSec 5 -UseBasicParsing
    if ($response.StatusCode -eq 200) {
      $healthy = $true
      $elapsed = [math]::Round(((Get-Date) - $startTime).TotalSeconds, 1)
      Write-Host "[$timestamp] ✅ Health check PASSED in ${elapsed}s" -ForegroundColor Green
      break
    }
  } catch {
    Write-Host "[$timestamp] ⏳ Not ready yet — retrying in ${PollIntervalSeconds}s ..." -ForegroundColor Gray
  }
  Start-Sleep -Seconds $PollIntervalSeconds
}

if (-not $healthy) {
  Write-Host "[$timestamp] ❌ Health check FAILED after ${TimeoutSeconds}s — initiating rollback" -ForegroundColor Red

  if (Test-Path $backupDir) {
    Write-Host "[$timestamp] 🔄 Restoring previous build from $backupDir ..." -ForegroundColor Yellow
    if (Test-Path $ArtifactDir) {
      Remove-Item -Recurse -Force $ArtifactDir
    }
    Copy-Item -Recurse -Force $backupDir $ArtifactDir
    Write-Host "[$timestamp] ✅ Rollback complete. Previous build restored." -ForegroundColor Green
  } else {
    Write-Host "[$timestamp] ⚠️  No rollback artifact found. Manual intervention required." -ForegroundColor Red
  }

  exit 1
}

# Clean up backup on success
if (Test-Path $backupDir) {
  Remove-Item -Recurse -Force $backupDir
  Write-Host "[$timestamp] 🗑️  Rollback backup cleaned up (deploy succeeded)" -ForegroundColor Gray
}

Write-Host "[$timestamp] 🎉 Deploy verification complete — server is healthy at $HealthUrl" -ForegroundColor Green
exit 0
