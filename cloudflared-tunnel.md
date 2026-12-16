# Cloudflare Tunnel Setup Reference

## Local File Locations (Windows)
- **Config file:** `C:\Users\Dell\.cloudflared\config.yml`
- **Credentials file:** `C:\Users\Dell\.cloudflared\1c455631-5076-4685-aa69-64fed903b346.json` (machine-specific; do not commit)
- **Tunnel ID:** `1c455631-5076-4685-aa69-64fed903b346`

## Active `config.yml`
```yaml
tunnel: 1c455631-5076-4685-aa69-64fed903b346
credentials-file: C:\Users\Dell\.cloudflared\1c455631-5076-4685-aa69-64fed903b346.json
protocol: auto
edge-ip-version: "4"
metrics: 127.0.0.1:2000
ingress:
  - hostname: api.whitecaves.com
    service: http://127.0.0.1:5000
    originRequest:
      noTLSVerify: true
      noHappyEyeballs: true
      connectTimeout: 10s
      tcpKeepAlive: 30s
      keepAliveConnections: 100
      keepAliveTimeout: 90s
  - hostname: server.whitecaves.com
    service: http://127.0.0.1:5000
    originRequest:
      noTLSVerify: true
      noHappyEyeballs: true
      connectTimeout: 10s
      tcpKeepAlive: 30s
      keepAliveConnections: 100
      keepAliveTimeout: 90s
  - hostname: whitecaves.com
    service: http://127.0.0.1:5000
    originRequest:
      noTLSVerify: true
      noHappyEyeballs: true
      connectTimeout: 10s
      tcpKeepAlive: 30s
      keepAliveConnections: 100
      keepAliveTimeout: 90s
  - service: http_status:404
```

## Running the Tunnel
```powershell
cloudflared tunnel run 1c455631-5076-4685-aa69-64fed903b346
```
