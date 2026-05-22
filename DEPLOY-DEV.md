# Deploy to a New Cloudflare Dev Domain

This guide sets up a **fresh Cloudflare Worker** under a new `*.workers.dev` subdomain — no custom domain needed.

---

## Prerequisites

- Node.js installed
- `wrangler` available (`npx wrangler` works, or `npm i -g wrangler`)
- A Cloudflare account (free tier is fine)

---

## Step 1 — Authenticate Wrangler

```bash
npx wrangler login
```

This opens a browser to authorize Wrangler against your CF account. Run `npx wrangler whoami` to confirm.

---

## Step 2 — Pick a Worker Name

Edit `wrangler.jsonc` and change the `"name"` field to something unique:

```jsonc
"name": "leadsnap-mcp-server"   // ← change this
```

Your worker will be reachable at:
```
https://<name>.<your-cf-subdomain>.workers.dev
```

---

## Step 3 — Set Up KV Namespaces

First, list any existing namespaces in your account:

```bash
npx wrangler kv namespace list
```

If you see namespaces matching `remote_mcp_server_oauth_kv1` and `OAUTH_KV`, copy their IDs and update `wrangler.jsonc` directly — **skip the create commands below**.

If they don't exist yet, create them:

```bash
npx wrangler kv namespace create "remote_mcp_server_oauth_kv1"
npx wrangler kv namespace create "OAUTH_KV"
```

> **Warning:** `wrangler kv namespace create` **appends** a new entry to `wrangler.jsonc` instead of replacing the existing one. After running each command you will end up with a duplicate binding, which causes this error on the next wrangler call:
>
> ```
> remote_mcp_server_oauth_kv1 assigned to multiple KV Namespace bindings.
> ```
>
> After creating each namespace, manually remove the old duplicate entry from `wrangler.jsonc`, keeping only the newly created ID.

The final `kv_namespaces` block in `wrangler.jsonc` should look like:

```jsonc
"kv_namespaces": [
  {
    "binding": "remote_mcp_server_oauth_kv1",
    "id": "<your id>"
  },
  {
    "binding": "OAUTH_KV",
    "id": "<your id>",
    "remote": true
  }
]
```

---

## Step 4 — Lock the Environment

```bash
node scripts/set-env.js Leadsnap
```

Valid options: `Leadsnap`, `Thrive`, `Staging`

This regenerates `src/worker.ts`, updates `wrangler.jsonc` vars, and writes `.dev.vars`.

---

## Step 5 — Deploy

```bash
npm run deploy
# or directly:
npx wrangler deploy
```

Wrangler will print the live URL:
```
https://leadsnap-mcp-server.<your-cf-subdomain>.workers.dev
```

---

## Step 6 — Verify

Open `https://<your-worker-url>/` in a browser — you should see the MCP home page.

Open `https://<your-worker-url>/authorize` — you should see the OAuth screen with a "Connecting to: https://app.leadsnap.com" banner and no environment dropdown.

---

## Switching Environments Later

```bash
node scripts/set-env.js Thrive   # or Staging, Leadsnap
npm run deploy
```

---

## Local Dev

```bash
npm run dev   # starts wrangler dev using .dev.vars
```

The local URL is `http://localhost:8787` by default.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `KV namespace not found` error | Run `wrangler kv namespace list`, copy the correct IDs into `wrangler.jsonc` |
| `assigned to multiple KV Namespace bindings` error | `wrangler kv namespace create` added a duplicate entry — remove the old ID from `wrangler.jsonc` manually |
| `A KV namespace with title "X" already exists` | Namespace already exists in your account — run `wrangler kv namespace list` to get its ID instead |
| Still shows old environment | Re-run Step 4, then Step 5 |
| `wrangler: command not found` | Use `npx wrangler` instead |
| Durable Object migration error | Worker name changed — run `wrangler deploy` once more; CF applies migrations automatically |
