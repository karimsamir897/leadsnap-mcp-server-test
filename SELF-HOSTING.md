# Self-Hosting the MCP Worker on Cloudflare

This guide walks through deploying a fresh instance of this worker to your own Cloudflare account, and how to lock it to a specific environment at deploy time.

For how the environment-locking mechanism works, see [ENV-LOCK.md](./ENV-LOCK.md).

---

## Prerequisites

- A [Cloudflare account](https://dash.cloudflare.com/sign-up) (free tier is enough)
- Node.js 18+ installed
- `wrangler` CLI — installed as a dev dependency, so `npx wrangler` works without a global install

---

## Step 1 — Install dependencies

From the `cloudflare-worker` directory:

```bash
npm install
```

---

## Step 2 — Authenticate with Cloudflare

```bash
npx wrangler login
```

This opens a browser window. Authorize the CLI to your Cloudflare account.

---

## Step 3 — Create the KV namespace

The worker uses a KV namespace to store OAuth tokens. Create it once:

```bash
npx wrangler kv namespace create remote-mcp-server-oauth-kv
```

Wrangler prints something like:

```
{ binding = "OAUTH_KV", id = "ae6fe7d7993146a9b8d54d87f73b0bdf" }
```

Copy the `id` value and update `wrangler.jsonc`:

```jsonc
"kv_namespaces": [
  {
    "binding": "OAUTH_KV",
    "id": "<your-id-here>"
  }
]
```

> If you are just redeploying from an existing setup that already has the right `id` in `wrangler.jsonc`, skip this step.

---

## Step 4 — Lock to a specific environment (optional but recommended)

If you want this deployment to serve **one environment only** (no dropdown on the auth page), run the set-env script before deploying:

```bash
# Valid values: Staging | Thrive | Leadsnap
node scripts/set-env.js Thrive
```

This will:
- Generate `src/worker.ts` with the environment locked in
- Update `wrangler.jsonc` — sets `"main"` to `src/worker.ts` and writes `MCP_ENVIRONMENT` into `vars`
- Update `.dev.vars` for local dev

See [ENV-LOCK.md](./ENV-LOCK.md) for a full explanation of what this does.

To deploy **without** locking (auth page shows the full environment dropdown), skip this step. The worker will pass all responses through unmodified.

---

## Step 5 — Deploy

```bash
npm run deploy
```

Wrangler compiles and uploads the worker. On success it prints the public URL:

```
https://thrive-mcp-api-mcp-server.<your-account>.workers.dev
```

---

## Step 6 — Connect a client

### MCP Inspector (quick test)

```bash
npx @modelcontextprotocol/inspector@latest
```

In the inspector UI, set Transport Type to `SSE` and enter:

```
https://thrive-mcp-api-mcp-server.<your-account>.workers.dev/sse
```

### Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or the equivalent on your OS:

```json
{
  "mcpServers": {
    "thrive_mcp_api": {
      "command": "npx",
      "args": ["mcp-remote", "https://thrive-mcp-api-mcp-server.<your-account>.workers.dev/sse"]
    }
  }
}
```

Restart Claude Desktop. A browser window will open to authorize — you will see the locked environment banner if you ran `set-env.js` in Step 4.

---

## Local development

To run the worker locally before deploying:

```bash
npm run dev
# or
npm start
```

The worker starts at `http://localhost:8787`. The `.dev.vars` file (written by `set-env.js`) supplies the `MCP_ENVIRONMENT` variable during local runs — no Cloudflare account needed.

---

## Switching environments on an existing deployment

Re-run the set-env script with a different argument and redeploy:

```bash
node scripts/set-env.js Leadsnap
npm run deploy
```

---

## Deploying multiple environments (separate workers)

To run each environment as its own isolated worker, deploy once per environment using Wrangler's `--name` flag:

```bash
node scripts/set-env.js Thrive
npx wrangler deploy --name thrive-mcp-thrive

node scripts/set-env.js Leadsnap
npx wrangler deploy --name thrive-mcp-leadsnap

node scripts/set-env.js Staging
npx wrangler deploy --name thrive-mcp-staging
```

Each deployment gets its own `workers.dev` subdomain and its own isolated KV/Durable Object state. Note that each will need its own KV namespace ID in `wrangler.jsonc` (or you can share one — it's just OAuth token storage).

---

## Troubleshooting

**Auth loop / stale token**
Clear the local MCP auth cache:
```bash
rm -rf ~/.mcp-auth
```

**Wrangler says KV namespace not found**
The `id` in `wrangler.jsonc` must match the namespace in your Cloudflare account. Re-run Step 3 or copy the correct ID from the Cloudflare dashboard under **Workers & Pages → KV**.

**`MCP_ENVIRONMENT` not taking effect locally**
Check that `.dev.vars` contains `MCP_ENVIRONMENT=<value>`. Re-running `node scripts/set-env.js <env>` will write it correctly.
