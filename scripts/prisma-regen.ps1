<#
.SYNOPSIS
  Lock-safe Prisma Client regeneration for White-Caves-Server on Windows.
  Gracefully stops any :5000 process locking query_engine-windows.dll.node,
  runs `npx prisma generate`, verifies enum exports, and restarts :5000.
#>
$ErrorActionPreference = 'Stop'
$ServerRoot = Split-Path -Parent $PSScriptRoot
Push-Location $ServerRoot

try {
  Write-Host '[prisma:regen] Checking for processes listening on port 5000...' -ForegroundColor Cyan
  $pm2Available = Get-Command pm2 -ErrorAction SilentlyContinue
  $wasPm2 = $false
  if ($pm2Available) {
    $pm2List = pm2 jlist 2>$null | ConvertFrom-Json -ErrorAction SilentlyContinue
    $pm2Proc = $pm2List | Where-Object { $_.name -eq 'white-caves-server' -and $_.pm2_env.status -eq 'online' }
    if ($pm2Proc) {
      $wasPm2 = $true
      Write-Host '[prisma:regen] Stopping PM2 process white-caves-server...' -ForegroundColor Yellow
      pm2 stop white-caves-server | Out-Null
    }
  }

  $portConns = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue
  if ($portConns) {
    $pids = $portConns | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $pids) {
      if ($procId -gt 0) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($proc -and $proc.ProcessName -match 'node|tsx|nodemon') {
          Write-Host "[prisma:regen] Stopping $($proc.ProcessName) (PID $procId) on :5000..." -ForegroundColor Yellow
          Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        }
      }
    }
    Start-Sleep -Milliseconds 800
  }

  # Also stop any nodemon/tsx/node worker running server/index.ts in White-Caves-Server
  $serverNodes = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'White-Caves-Server' -and $_.CommandLine -match 'server[/\\]index\.ts|nodemon|tsx' }
  foreach ($sn in $serverNodes) {
    Write-Host "[prisma:regen] Stopping server worker PID $($sn.ProcessId)..." -ForegroundColor Yellow
    Stop-Process -Id $sn.ProcessId -Force -ErrorAction SilentlyContinue
  }
  if ($serverNodes) { Start-Sleep -Milliseconds 1000 }

  Write-Host '[prisma:regen] Running npx prisma generate...' -ForegroundColor Cyan
  npx prisma generate
  if ($LASTEXITCODE -ne 0) {
    throw "prisma generate failed with exit code $LASTEXITCODE"
  }

  $clientIndex = Join-Path $ServerRoot 'node_modules\.prisma\client\index.d.ts'
  if (-not (Test-Path $clientIndex)) {
    throw "Generated Prisma client types not found at $clientIndex"
  }
  $clientContent = Get-Content $clientIndex -Raw
  foreach ($enumName in @('EmployeeWorkforceType', 'StakeholderCategory')) {
    if ($clientContent -notmatch $enumName) {
      throw "Expected enum '$enumName' missing from generated Prisma client."
    }
  }
  Write-Host '[prisma:regen] Verified EmployeeWorkforceType and StakeholderCategory exports.' -ForegroundColor Green

  if ($wasPm2) {
    Write-Host '[prisma:regen] Restarting PM2 white-caves-server...' -ForegroundColor Cyan
    pm2 start white-caves-server | Out-Null
  } else {
    Write-Host '[prisma:regen] Starting :5000 server in background...' -ForegroundColor Cyan
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npx tsx server/index.ts' -WorkingDirectory $ServerRoot -WindowStyle Hidden
  }

  $healthUrl = 'http://localhost:5000/api/aegis/health'
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 1000
    try {
      $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 2
      if ($resp.StatusCode -eq 200) {
        $ready = $true
        break
      }
    } catch {
      # Retry until server is up
    }
  }

  if (-not $ready) {
    throw "Server did not respond 200 OK at $healthUrl within 30s"
  }
  Write-Host '[prisma:regen] Server :5000 is UP (200 OK).' -ForegroundColor Green
}
finally {
  Pop-Location
}
