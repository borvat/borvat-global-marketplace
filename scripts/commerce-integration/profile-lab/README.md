# Public store profile boundary

This disposable check uses PGlite 0.6.3 in memory with invented rows. The fixture checks the SHA-256 of the original July file before extracting its public profile tables, public read routine and execution grants. Everything else, including company identities and stores, is a minimal fixture. Seed states model earlier administrative decisions. The script does not invoke a write workflow or install triggers.

Run from the repository root with an existing local PGlite package directory.

```sh
export PGLITE_PACKAGE_DIR=/absolute/path/to/node_modules/@electric-sql/pglite
node --import ./scripts/foundation/no-external-network.mjs --test scripts/commerce-integration/profile-lab/verify.mjs
```

For the additional SSR/browser check, use a disposable worktree and the browser evidence variables in the integration review. Run `build.mjs default --synthetic-site` under the same network guard and then `route-fixture/site-browser.mjs --store-only`. The test allows a loopback GET against Nitro. Only Nitro can call a second, read-only loopback double for `public_get_store_profile`. It uses a fixed synthetic publishable key, checks the request headers and arguments, and reads the fixture as an anonymous visitor. It also exercises unavailability, mismatched data and a withdrawn approval. No real session or external provider is used. This is a PostgREST-shaped test double, not a hosted API.

The original SQL checks an approved legal identity and a published profile. A profile alone does not establish an active merchant store, a product linkage, sales performance, contact permission, a promise for an address or eligibility for a commercial guarantee. The result is independent of the legacy public seller name. The web service returns a narrower shape and never passes through arbitrary media URLs. The underlying SQL routine still allows anonymous callers to read its original fields. Enforce independent moderation and the approved public field set at the database boundary before enabling real submissions.
