# Private suggestions in a disposable database

The old seller tools attempted to insert directly into `product_suggestions`. The recovered migrations grant table privileges and enable row security. The reviewed sections supply no INSERT policy for the signed-in user. The former happy-path HTTP fixture could not detect that difference.

`record-product-suggestion-v1.sql` is a candidate for review, outside the application migrations. No script here reads a database URL. Nothing provisions a service or changes an existing site. The preview and price calculation work without the candidate. A save request fails visibly if the RPC is missing. There is no administrative retry or direct insert.

## Replay

From the repository root, point `PGLITE_PACKAGE_DIR` at an already installed local `@electric-sql/pglite` version 0.6.3 and run

```sh
node --import ./scripts/foundation/no-external-network.mjs --test scripts/commerce-integration/proposal-lab/verify.mjs
```

The test verifies whole-file digests before taking fixed sections from four historical files. Those sections define roles, products, read policies, the proposal table, the audit table, versioning and the original decision function. It runs them in a new in-memory engine with a synthetic `auth` schema. It skips unrelated data and fixture operations. A rollback must remove the function, pending request and approval together.

## Boundaries for review

- Only an authenticated seller or administrator acting on their **own** product can submit a request. The user ID is derived from the session. A pending item is never published by the routine.
- The row lock serializes submissions. The check covers the stored version, prior field and exact proposal. An identical retry resolves to the same pending ID. A rejected request cannot be reopened by a retry.
- The price model uses explicit cents for a whole pack and basis points. The database checks the current and proposed margins. The seller screen independently recalculates the exact minimum and verifies the version before calling the existing decision function. A calculation cannot post costs, pay a seller or determine a commission tariff.
- The private scenario contains costs. It must remain visible only to the appropriate seller and must stay out of public results and general audit summaries. The legacy schema identifies a seller by account. It cannot certify shop or legal-company attribution.
- The test covers selected source statements and synthetic identities. It cannot attest to a hosted schema, actual grants, parallel sessions, a managed identity provider or retention controls. A separate review of grants, ownership, local contact filters, concurrent sessions and rollback is necessary before any deployment.
