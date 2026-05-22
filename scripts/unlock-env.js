#!/usr/bin/env node

/**
 * Usage: node scripts/unlock-env.js
 *
 * Removes the environment lock set by set-env.js. Restores the OAuth
 * auth screen to show the full environment <select> dropdown.
 *
 * It reverses the three writes made by set-env.js:
 *
 *   1. Points wrangler.jsonc "main" back at src/index.ts.
 *   2. Removes MCP_ENVIRONMENT from wrangler.jsonc vars (drops the vars
 *      block entirely if it becomes empty).
 *   3. Removes MCP_ENVIRONMENT from .dev.vars.
 *
 * src/worker.ts is left in place but is no longer the entry point.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// ─── 1. Update wrangler.jsonc ─────────────────────────────────────────────────

const wranglerPath = path.join(root, 'wrangler.jsonc');
let wrangler = fs.readFileSync(wranglerPath, 'utf8');

// Point "main" back at the real entry point
wrangler = wrangler.replace(/"main"\s*:\s*"[^"]*"/, '"main": "src/index.ts"');

// Remove the MCP_ENVIRONMENT line (with optional trailing comma)
wrangler = wrangler.replace(/\n\s*"MCP_ENVIRONMENT"\s*:\s*"[^"]*",?/g, '');

// Drop an empty vars block: "vars": {}  (possibly with only whitespace inside)
wrangler = wrangler.replace(/,?\s*"vars"\s*:\s*\{\s*\}/g, '');

fs.writeFileSync(wranglerPath, wrangler, 'utf8');
console.log('wrangler.jsonc  →  main="src/index.ts"  MCP_ENVIRONMENT removed');

// ─── 2. Update .dev.vars ──────────────────────────────────────────────────────

const devVarsPath = path.join(root, '.dev.vars');
if (fs.existsSync(devVarsPath)) {
  let devVars = fs.readFileSync(devVarsPath, 'utf8');
  devVars = devVars.replace(/^MCP_ENVIRONMENT\s*=.*\n?/m, '');
  fs.writeFileSync(devVarsPath, devVars, 'utf8');
  console.log('.dev.vars       →  MCP_ENVIRONMENT removed');
} else {
  console.log('.dev.vars       →  not found, skipped');
}

console.log('\nEnvironment lock removed. Run "wrangler deploy" to publish.');
