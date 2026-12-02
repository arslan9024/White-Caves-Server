$ErrorActionPreference = "SilentlyContinue"
$Port = 5001
$LogPath = Join-Path $PSScriptRoot "..\server-dev.log"

$isUp = (Test-NetConnection -ComputerName "127.0.0.1" -Port $Port -InformationLevel Quiet)

if (-not $isUp) {
    Write-Output "STATUS: DOWN (port $Port unreachable)"
    if (Test-Path $LogPath) {
        Write-Output "--- LAST 60 LINES OF server-dev.log ---"
        Get-Content $LogPath -Tail 60
    } else {
        Write-Output "server-dev.log not found at $LogPath"
    }
    exit 1
}

Write-Output "STATUS: UP (port $Port listening)"
exit 0
