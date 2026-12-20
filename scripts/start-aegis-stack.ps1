<#
.SYNOPSIS
  AEGIS V6.0 Resilient Stack Supervisor for White-Caves-Server (:5000) + Cloudflared Tunnel.
  Prevents EADDRINUSE conflicts, supervises both processes, and restarts with exponential backoff.
#>
param(
  [string]$TunnelId = "1c455631-5076-4685-aa69-64fed903b346",
  [int]$Port = 0,
  [string]$HealthUrl = ""
)

$ErrorActionPreference = "Continue"
$ServerRoot = Split-Path -Parent $PSScriptRoot
if ($Port -le 0) {
  $manifestPath = Join-Path $ServerRoot "ports.manifest.json"
  $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
  $Port = [int]$manifest.ports.server
}
if ([string]::IsNullOrWhiteSpace($HealthUrl)) {
  $HealthUrl = "http://127.0.0.1:$Port/api/aegis/health"
}

function Test-PortInUse([int]$CheckPort) {
  $conn = Get-NetTCPConnection -LocalPort $CheckPort -State Listen -ErrorAction SilentlyContinue
  return $null -ne $conn
}

function Start-ServerProcess {
  if (Test-PortInUse -CheckPort $Port) {
    Write-Host "[AEGIS] Port $Port already in use. Skipping duplicate server launch." -ForegroundColor Yellow
    return $null
  }
  Write-Host "[AEGIS] Starting White-Caves-Server on :$Port..." -ForegroundColor Cyan
  return Start-Process -FilePath "npx.cmd" -ArgumentList "tsx", "server/index.ts" -WorkingDirectory $ServerRoot -PassThru -NoNewWindow
}

function Start-TunnelProcess {
  $existing = Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue
  if ($existing) {
    Write-Host "[AEGIS] cloudflared already running (PID: $($existing[0].Id))." -ForegroundColor Yellow
    return $existing[0]
  }
  Write-Host "[AEGIS] Starting cloudflared tunnel $TunnelId..." -ForegroundColor Cyan
  return Start-Process -FilePath "cloudflared" -ArgumentList "tunnel", "run", $TunnelId -PassThru -NoNewWindow
}

function Sync-TunnelIngressPort {
  $syncScript = Join-Path (Split-Path -Parent $ServerRoot) "White-Caves-Frontend\scripts\syncCloudflaredIngress.ts"
  if (Test-Path $syncScript) {
    try {
      & npx.cmd tsx $syncScript | Out-Host
    } catch {
      Write-Host "[AEGIS] Non-blocking tunnel port sync warning: $_" -ForegroundColor DarkYellow
    }
  }
}

function Wait-ForOriginReady([int]$TimeoutSec = 30) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  Write-Host "[AEGIS] Waiting for origin $HealthUrl before starting cloudflared..." -ForegroundColor Cyan
  while ((Get-Date) -lt $deadline) {
    try {
      $resp = Invoke-WebRequest -Uri $HealthUrl -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
      if ($resp.StatusCode -eq 200) {
        Write-Host "[AEGIS] Origin 127.0.0.1:$Port is READY." -ForegroundColor Green
        return $true
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  Write-Host "[AEGIS] Warning: Origin did not answer within ${TimeoutSec}s; continuing tunnel startup." -ForegroundColor Yellow
  return $false
}

$serverProc = Start-ServerProcess
Sync-TunnelIngressPort
Wait-ForOriginReady -TimeoutSec 30 | Out-Null
$tunnelProc = Start-TunnelProcess
$backoffSec = 2

while ($true) {
  Start-Sleep -Seconds 5

  if ($serverProc -and $serverProc.HasExited) {
    Write-Host "[AEGIS] Server exited (code $($serverProc.ExitCode)). Restarting in ${backoffSec}s..." -ForegroundColor Red
    Start-Sleep -Seconds $backoffSec
    $backoffSec = [Math]::Min($backoffSec * 2, 30)
    $serverProc = Start-ServerProcess
  } elseif ($null -eq $serverProc -and -not (Test-PortInUse -CheckPort $Port)) {
    $serverProc = Start-ServerProcess
  } else {
    try {
      $resp = Invoke-WebRequest -Uri $HealthUrl -TimeoutSec 3 -UseBasicParsing -ErrorAction Stop
      if ($resp.StatusCode -eq 200) { $backoffSec = 2 }
    } catch {
      Write-Host "[AEGIS] Health check failed on $HealthUrl" -ForegroundColor DarkYellow
    }
  }

  if ($tunnelProc -and $tunnelProc.HasExited) {
    Write-Host "[AEGIS] cloudflared exited (code $($tunnelProc.ExitCode)). Restarting in ${backoffSec}s..." -ForegroundColor Red
    Start-Sleep -Seconds $backoffSec
    $backoffSec = [Math]::Min($backoffSec * 2, 30)
    $tunnelProc = Start-TunnelProcess
  }
}
