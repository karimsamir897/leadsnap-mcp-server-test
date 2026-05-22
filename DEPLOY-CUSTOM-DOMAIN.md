# Deploy to a Custom Domain

This guide deploys the worker to a domain you own (e.g. `mcp.leadsnap.com`) instead of the default `*.workers.dev` subdomain.

---

## Prerequisites

- Domain is already added to your Cloudflare account (i.e. Cloudflare is the DNS provider)
- `wrangler` authenticated (`npx wrangler whoami`)
- KV namespaces set up and `wrangler.jsonc` IDs correct (see [DEPLOY-DEV.md](DEPLOY-DEV.md) Steps 1–3)

---

## Step 1 — Add a Custom Domain in `wrangler.jsonc`

```jsonc
{
  "name": "leadsnap-mcp-server",
  "main": "src/index.ts",

  // Add this block:
  "custom_domains": [
    { "pattern": "mcp.leadsnap.com" }
  ]
}
```

Replace `mcp.leadsnap.com` with your subdomain. Cloudflare automatically provisions an SSL certificate — no manual cert setup needed.

> **Workers.dev still works** alongside a custom domain. Both URLs will serve the same worker.

---

## Step 2 — Lock the Environment (if needed)

Skip this if you want users to choose their environment via the dropdown.

```bash
node scripts/set-env.js Leadsnap   # or Thrive | Staging
```

To remove a lock later: `node scripts/unlock-env.js`

---

## Step 3 — Deploy

```bash
npm run deploy
```

Wrangler will output both URLs:
```
https://leadsnap-mcp-server.<subdomain>.workers.dev
https://mcp.leadsnap.com
```

---

## Step 4 — Verify

Open `https://mcp.leadsnap.com/` — you should see the MCP home page.

Open `https://mcp.leadsnap.com/authorize` — verify the correct environment is shown.

---

## Switching to a Different Subdomain

Update the pattern in `wrangler.jsonc` and redeploy:

```jsonc
"custom_domains": [
  { "pattern": "mcp2.leadsnap.com" }
]
```

The old subdomain stops routing to the worker automatically after the next deploy.

---

## Multiple Domains

You can serve the same worker on several domains at once:

```jsonc
"custom_domains": [
  { "pattern": "mcp.leadsnap.com" },
  { "pattern": "mcp.crmthrive.com" }
]
```

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Could not find zone for domain` | Domain is not in your Cloudflare account — add it at dash.cloudflare.com first |
| SSL not working after deploy | Wait 1–2 minutes for CF to provision the certificate |
| Custom domain returns 522/523 | Worker deployed correctly but DNS hasn't propagated yet — wait a few minutes |
| Workers.dev URL works but custom domain doesn't | Check `custom_domains` is spelled correctly in `wrangler.jsonc` and redeploy |
