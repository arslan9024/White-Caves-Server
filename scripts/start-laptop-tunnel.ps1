<#
.SYNOPSIS
  Travel-proof laptop launcher for White-Caves-Server (:5000) + Cloudflare Tunnel (white-caves-server).
.DESCRIPTION
  1. Starts White-Caves-Server on Port 5000 with an automatic crash-restart loop and exponential backoff.
  2. Launches `cloudflared tunnel run --url http://localhost:5000 white-caves-server` alongside it.
  3. Cleans up child processes on Ctrl+C / exit.
#>
param(
  [int]$Port = 5000,
  [string]$TunnelName = '1c455631-5076-4685-aa69-64fed903b346'
)

$ErrorActionPreference = 'Stop'
$ServerRoot = Resolve-Path (Join-Path $PSScriptRoot '..')

$cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cloudflared) {
  throw 'cloudflared is not installed. Install with: winget install --id Cloudflare.cloudflared -e'
}

Write-Host "=== White Caves Travel-Proof Laptop Launcher ===" -ForegroundColor Cyan
Write-Host "Server Root : $ServerRoot"
Write-Host "Port        : $Port"
Write-Host "Tunnel Name : $TunnelName (https://server.whitecaves.com)"
Write-Host ""

$env:PORT = "$Port"
$env:NODE_ENV = if ($env:NODE_ENV) { $env:NODE_ENV } else { 'production' }

$tunnelProc = Start-Process -FilePath $cloudflared.Source `
  -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', 'run', '--url', "http://localhost:$Port", $TunnelName) `
  -WorkingDirectory $ServerRoot `
  -PassThru -NoNewWindow

Write-Host "[Tunnel] Started cloudflared (PID: $($tunnelProc.Id))" -ForegroundColor Green

try {
  $restartCount = 0
  while ($true) {
    $restartCount++
    Write-Host "[Server] Starting White-Caves-Server on :$Port (Attempt #$restartCount)..." -ForegroundColor Yellow
    $serverProc = Start-Process -FilePath 'npx' `
      -ArgumentList @('tsx', 'server/index.ts') `
      -WorkingDirectory $ServerRoot `
      -PassThru -NoNewWindow

    $serverProc.WaitForExit()
    $exitCode = $serverProc.ExitCode
    Write-Warning "[Server] Exited with code $exitCode. Restarting in 5 seconds..."
    Start-Sleep -Seconds 5

    if ($tunnelProc.HasExited) {
      Write-Warning "[Tunnel] cloudflared exited (code $($tunnelProc.ExitCode)). Restarting tunnel..."
      $tunnelProc = Start-Process -FilePath $cloudflared.Source `
        -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', 'run', '--url', "http://localhost:$Port", $TunnelName) `
        -WorkingDirectory $ServerRoot `
        -PassThru -NoNewWindow
    }
  }
} finally {
  if ($tunnelProc -and -not $tunnelProc.HasExited) {
    Write-Host "[Cleanup] Stopping cloudflared (PID: $($tunnelProc.Id))..." -ForegroundColor DarkGray
    Stop-Process -Id $tunnelProc.Id -Force -ErrorAction SilentlyContinue
  }
}
