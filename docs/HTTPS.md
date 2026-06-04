# HTTPS / PWA Setup

PWA installation (`chrome://settings/install` / iOS "Add to Home Screen")
**requires a secure context**.  The dashboard uses `vite-plugin-pwa` and
calls `navigator.serviceWorker.register(...)`; the browser refuses to
register a service worker on `http://` origins unless the hostname is
`localhost` / `127.0.0.1`.  LAN hosts (`192.168.x.x`, `10.x.x.x`, …) are
*not* exempt — you'll get a silent `ServiceWorker.register` rejection
and the PWA install prompt never appears.

This document covers three supported paths.  Pick the one that fits
your network.

## 1. Tailscale Funnel (zero-config, recommended)

If you already have [Tailscale](https://tailscale.com) on the host:

```bash
# exposes http://localhost:8521 as https://<node>.ts.net
tailscale funnel 8521
```

- Pro: instant TLS via Let's Encrypt, no port forwarding, works through
  CGNAT.
- Con: clients must also be on your Tailscale tailnet.
- Constellation's `CORS_ORIGINS` should include `https://<node>.ts.net`
  in `.env`:
  ```env
  CORS_ORIGINS=https://<node>.ts.net,http://localhost:5173
  ```

## 2. mkcert (self-signed, same LAN)

```bash
# install once
brew install mkcert        # or: apt install mkcert
mkcert -install

# generate a cert for your LAN IP
mkcert constellation.lan 192.168.1.42 localhost 127.0.0.1
# → constellation.lan+3.pem and constellation.lan+3-key.pem

# point Constellation at them
CONSTELLATION_TLS_CERT=./constellation.lan+3.pem \
CONSTELLATION_TLS_KEY=./constellation.lan+3-key.pem \
pnpm start
```

**Important:** clients must trust the mkcert CA.  For LAN-only
deployments, run `mkcert -install` on each client once, or push the
root CA via MDM.  iOS clients need the CA profile installed via
Settings → General → VPN & Device Management.

## 3. Reverse proxy (Caddy / nginx / Traefik)

Run a reverse proxy that terminates TLS in front of the Constellation
Node process.  Caddy is the lowest-friction option — drop a
`Caddyfile` next to the project and you're done:

```caddyfile
constellation.lan, 192.168.1.42 {
    reverse_proxy localhost:8521
}
```

```bash
caddy run --config Caddyfile
```

For nginx / Traefik, the upstream stays `http://127.0.0.1:8521` and
TLS is handled at the proxy.

## Verifying

Once TLS is up, the top-bar's `Install` button (PWA) becomes active
on `https://` origins.  The dashboard surfaces a small "PWA available"
pill on Chrome / Edge; on iOS Safari the install lives under
*Share → Add to Home Screen*.

If you want to test the install flow on `http://localhost:8521`, the
service worker registers fine — the constraint is only for *non-local*
hosts.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `navigator.serviceWorker` is undefined in DevTools | Mixed content / non-secure context | Use one of the three paths above |
| PWA install prompt never shows | Site is on `http://` non-local | Switch to `https://` |
| `ServiceWorker.register` rejects silently | Wrong MIME or 404 on `sw.js` | Rebuild with `pnpm build`; check Network tab |
| Clients see `NET::ERR_CERT_AUTHORITY_INVALID` | mkcert CA not trusted on the client | Install the CA on each client (step 2 above) |
