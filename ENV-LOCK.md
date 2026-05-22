# Environment Lock — How It Works

## Problem

The MCP OAuth authorization page renders a `<select>` dropdown letting users pick which environment (Staging, Thrive, Leadsnap) to connect to. For production deployments, we want the worker locked to a **single** environment — no dropdown, no choice.

## Solution

Two files work together to achieve this without touching any Stainless-managed source files (`src/index.ts`, `src/utils.ts`, `src/app.ts`):

| File | Role |
|------|------|
| `scripts/set-env.js` | One-time setup script — run before deploying |
| `src/worker.ts` | Generated entry-point wrapper — runs at request time |

---

## `scripts/set-env.js` — Setup Script

Run once before deployment:

```bash
node scripts/set-env.js Thrive
# or: Staging | Leadsnap
```

It performs three writes:

1. **Generates `src/worker.ts`** — a thin wrapper that intercepts the `/authorize` response and rewrites it using Cloudflare's `HTMLRewriter`.

2. **Updates `wrangler.jsonc`** — points `"main"` at `src/worker.ts` and sets `MCP_ENVIRONMENT` in the `vars` block:
   ```jsonc
   "main": "src/worker.ts",
   "vars": {
     "MCP_ENVIRONMENT": "Thrive"
   }
   ```

3. **Updates `.dev.vars`** — sets `MCP_ENVIRONMENT=Thrive` for local `wrangler dev` runs.

---

## `src/worker.ts` — Request-Time Rewriter

This file is **generated** by `set-env.js`. Do not edit it manually.

It wraps the default MCP handler and intercepts responses to `/authorize`:

```
Request → defaultHandler.fetch() → Response
                                        ↓ (only if /authorize)
                                   HTMLRewriter
                                        ↓
                              Rewritten Response
```

### What `HTMLRewriter` does

It makes **two DOM mutations** on the `/authorize` HTML before sending it to the browser:

**1. Replace the environment dropdown with a hidden input**

```html
<!-- Before -->
<select name="clientopt_environment"> ... </select>

<!-- After -->
<input type="hidden" name="clientopt_environment" value="Thrive" />
```

The user never sees a dropdown — the environment is silently fixed.

**2. Insert a "Connecting to" banner above the approve button**

```html
<!-- Inserted before <button value="login_approve"> -->
<div class="bg-blue-50 border border-blue-200 ...">
  <span class="font-semibold">Connecting to:</span> https://app.crmthrive.com
</div>
```

This gives the user a clear visual confirmation of which environment they're authorizing against.

### Environment → URL mapping

| `MCP_ENVIRONMENT` | Base URL |
|-------------------|----------|
| `Staging` | `https://staging.crmthrive.com` |
| `Thrive` | `https://app.crmthrive.com` |
| `Leadsnap` | `https://app.leadsnap.com` |

If `MCP_ENVIRONMENT` is not set, the worker passes responses through untouched (no rewriting).

---

## Deployment Flow

```
1. node scripts/set-env.js Thrive   ← generates worker.ts, updates wrangler.jsonc
2. wrangler deploy                  ← deploys the locked worker
```

To switch environments, re-run `set-env.js` with a different argument and redeploy.

---

## Rollback — Restore the Environment Dropdown

```bash
node scripts/unlock-env.js
wrangler deploy
```

That's it. The script reverses all three writes made by `set-env.js`:

| What changes | Before (locked) | After (unlocked) |
|---|---|---|
| `wrangler.jsonc` `"main"` | `src/worker.ts` | `src/index.ts` |
| `wrangler.jsonc` vars | `"MCP_ENVIRONMENT": "..."` | removed |
| `.dev.vars` | `MCP_ENVIRONMENT=...` | removed |

`src/worker.ts` is left in place but is no longer the entry point and will not run.
