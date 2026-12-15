# BORVAT #39 private synthetic acceptance

This candidate does not change the default or isolated storefront. The existing public synthetic preview is not evidence that the connected checkout is installed.

## Prepared start

Use Node 24 and the frozen application dependencies. Take the reviewed candidate commit, not the configured October SKU branch.

```sh
npm run commerce:build:connected-test
mkdir -p apps/marketplace/dist
node --import ./scripts/foundation/no-external-network.mjs \
  --import ./apps/marketplace/node_modules/tsx/dist/loader.mjs \
  scripts/commerce-integration/lab/catalog.ts > apps/marketplace/dist/hosted-catalog.json
node scripts/commerce-integration/start-private-preview.mjs
```

The starter requires Render's exact approved #39 URL, the actual writable disk mount at `/var/data/borvat`, the dedicated mode `BORVAT_PREVIEW_MODE=private-synthetic-v1`, and distinct 32-byte random secrets (hex) `BORVAT_PREVIEW_GATE` and `BORVAT_PREVIEW_FIXTURE`. Provide these from secret configuration, not from Git or logs. Leave auto-deploy disabled. Keep the fixture key stable when reopening the same synthetic database. Do not copy production credentials or data. The separate mode replaces the unauthenticated demo at this hostname while active. Set the health check to `/healthz`; all other routes require the private preview gate. Authenticate separately as each fictional application role. Do not give the gate or operator identities to the public.

For staging verification, check unauthorized delivery first, then an exact synthetic order from two stores. Capture, pick, pack and ship each portion, verify both invoice references, reopen the same order after a controlled restart, then refund one of seller A's items and reconcile both statements. The return must not alter seller B's invoice or statement. Keep #55, the main branch and all live commerce untouched. An integration using test-double warehouse, invoices and payment is not commercial acceptance or proof of native ERP behavior.

Local integration: `tests/commerce-server/test-fixture-reopen.test.mjs` tests the authenticated HTTPS handler in-process without reaching Render. A mounted volume and browser acceptance remain separate checks.
