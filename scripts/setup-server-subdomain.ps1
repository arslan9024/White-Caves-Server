<#
.SYNOPSIS
  1-time Cloudflare Tunnel setup helper for server.whitecaves.com.
.DESCRIPTION
  Documents and optionally executes the 2 Cloudflare commands required to route
  https://server.whitecaves.com to your laptop's localhost:5000 server.
#>
param(
  [switch]$Execute
)

Write-Host "=== Cloudflare Tunnel Setup for server.whitecaves.com ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Run these 2 commands once on your laptop:" -ForegroundColor Yellow
Write-Host "  1. cloudflared tunnel create white-caves-server"
Write-Host "  2. cloudflared tunnel route dns white-caves-server server.whitecaves.com"
Write-Host ""

if ($Execute) {
  $cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue
  if (-not $cloudflared) {
    throw 'cloudflared not found. Install with: winget install --id Cloudflare.cloudflared -e'
  }
  & cloudflared tunnel create white-caves-server
  & cloudflared tunnel route dns white-caves-server server.whitecaves.com
  Write-Host "Done! Now run: npm run start:laptop" -ForegroundColor Green
}
