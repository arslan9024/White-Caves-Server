<#
.SYNOPSIS
  AEGIS V6.0 — Reconnects a WhatsApp Fleet SIM from its saved LocalAuth/Vault snapshot.
  Reads server port dynamically from ports.manifest.json (zero hardcoded ports).
  Supports double-submit CSRF + Bearer JWT via -AuthToken, $env:AEGIS_AUTH_TOKEN, or -Email/-Password.
.EXAMPLE
  .\scripts\reconnect-whatsapp-sim.ps1 -PhoneDigits 971505760056 -Email "admin@whitecaves.ae" -Password "<pass>"
  .\scripts\reconnect-whatsapp-sim.ps1 -PhoneDigits 971505760056 -AuthToken "<jwt>"
#>
param(
  [string]$PhoneDigits = "971505760056",
  [switch]$ForceNewPairing,
  [string]$AuthToken = $env:AEGIS_AUTH_TOKEN,
  [string]$Email = $env:AEGIS_ADMIN_EMAIL,
  [string]$Password = $env:AEGIS_ADMIN_PASSWORD
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $repoRoot "ports.manifest.json"
if (-not (Test-Path $manifestPath)) {
  throw "ports.manifest.json not found at $manifestPath"
}

$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$serverPort = if ($env:PORT) { $env:PORT } else { $manifest.ports.server }
if (-not $serverPort) {
  throw "Server port missing in $manifestPath"
}

$baseUri = "http://localhost:$serverPort"
$webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrfToken = ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N"))
$csrfCookie = New-Object System.Net.Cookie("csrf_token", $csrfToken, "/", "localhost")
$webSession.Cookies.Add($csrfCookie)

if (-not $AuthToken) {
  if ($Email -and $Password) {
    Write-Host "[wa-reconnect] Obtaining JWT via POST $baseUri/api/auth/login..."
    $loginBody = @{ email = $Email; password = $Password } | ConvertTo-Json -Compress
    $loginHeaders = @{
      "Content-Type" = "application/json"
      "x-csrf-token" = $csrfToken
    }
    $loginResp = Invoke-RestMethod `
      -Uri "$baseUri/api/auth/login" `
      -Method Post `
      -WebSession $webSession `
      -Headers $loginHeaders `
      -Body $loginBody `
      -TimeoutSec 15
    $AuthToken = if ($loginResp.token) { $loginResp.token } elseif ($loginResp.data.token) { $loginResp.data.token } else { $loginResp.accessToken }
    # Refresh CSRF token if server rotated csrf_token cookie on login
    $serverCookie = $webSession.Cookies.GetCookies($baseUri) | Where-Object { $_.Name -eq "csrf_token" } | Select-Object -First 1
    if ($serverCookie -and $serverCookie.Value) {
      $csrfToken = $serverCookie.Value
    }
  }
}

if (-not $AuthToken) {
  Write-Error "[wa-reconnect] Missing auth token (endpoint requires Bearer JWT). Pass -AuthToken '<jwt>', set `$env:AEGIS_AUTH_TOKEN, or pass -Email and -Password."
  exit 1
}

$digits = ($PhoneDigits -replace '\D', '')
$masked = if ($digits.Length -ge 4) { "***$($digits.Substring($digits.Length - 4))" } else { "***INVALID" }
$uri = "$baseUri/api/whatsapp/fleet/$digits/reconnect"
$body = @{ forceNewPairing = [bool]$ForceNewPairing } | ConvertTo-Json -Compress
$headers = @{
  "Content-Type"  = "application/json"
  "Authorization" = "Bearer $AuthToken"
  "x-csrf-token"  = $csrfToken
}

Write-Host "[wa-reconnect] Triggering vault reconnect for $masked via port $serverPort (forceNewPairing=$([bool]$ForceNewPairing))..."
try {
  $response = Invoke-RestMethod `
    -Uri $uri `
    -Method Post `
    -WebSession $webSession `
    -Headers $headers `
    -Body $body `
    -TimeoutSec 30
  $response | ConvertTo-Json -Depth 6
} catch {
  Write-Error "[wa-reconnect] Request failed for $masked on port ${serverPort}: $($_.Exception.Message)"
  exit 1
}
