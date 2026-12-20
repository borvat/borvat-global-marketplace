# Member applications in a disposable database

A Dutch KVK number is a domestic registration. The original submit routine requires an active identifier of type `kvk`, even for an application from another country. A company can also have several stores. Changing the selected store must never transfer an application to a different store by accident.

The seller form defaults to Dutch and has German, French and English copies. In Belgium, either Dutch or French can be used without changing the registration country. Identity and application are separate drafts. The member RPCs are separate transactions. A failed operation can leave a partly saved draft. The form checks ownership and the saved values, keeps the remaining edits and allows an explicit retry. The legacy upsert and Dutch submission APIs lack an atomic version comparison. Readback detects a mismatch but cannot prevent all concurrent changes. A public trading name is a separate, account-wide choice.

## Review candidate

`seller-request-market-review-v1.sql` is outside the migration directory. It only requests independent review of a saved Belgian, French or German application. It matches the exact company, active membership, shop, application version and member-visible identity under locks. It cannot grant a role, decide a review, certify a registration, activate tax treatment or publish an offer. The existing Dutch endpoint remains in use for the Netherlands. An absent service keeps the other markets in draft. A rejected or conflicting identifier requires a correction. The pilot asks for a matching VAT number. This describes the scope of the test, not national eligibility law.

## Running the isolated checks

From the repository root with the marketplace dependencies installed, point `PGLITE_PACKAGE_DIR` at an existing local installation of `@electric-sql/pglite` version 0.6.3 and run

```sh
node --import ./scripts/foundation/no-external-network.mjs --import ./apps/marketplace/node_modules/tsx/dist/loader.mjs --test scripts/commerce-integration/intake-lab/verify.mjs
```

The test pins the complete source files before extracting specific membership, identity, application, review and Dutch submission statements. It exercises the real TypeScript form against an in-memory engine with synthetic users and companies. It reads no connection string and calls no registry. The original migration directory includes unrelated data operations and must never be replayed as a set.

This evidence covers the selected statements and a single connection. It cannot attest to a hosted schema, actual grants, an external registry, parallel production users or legal compliance. Keep candidate SQL, identifiers, private contact details and decision evidence off shared services until a separate privacy, policy, concurrency, grant and deployment review.

## Rejection and correction

A test of the original request after rejection showed an application in `draft` while the company identity stayed `rejected` and uneditable. The separate `seller-reopen-application-v1.sql` candidate restores both records in a single transaction on an explicit request. It can repair the previous partial state. It preserves the rejection reason and history, does not repeat the reopen event and never resubmits automatically. When the function is unavailable the UI does not attempt the original partial operation.

## Reviewer decisions

The original list is read by one status at a time in pages of 20 plus a look-ahead row. An account or version change invalidates the open decision. The separate `review-seller-application-v2.sql` candidate uses the existing review role check and refuses self-review, including at the detail step. The private dossier projects the submitted registration and address, declared plan, seller note and history. It omits contact columns and unrelated identifiers. Free text can still contain personal information. Treat the whole dossier and request bodies as confidential.

The reviewer checks evidence independently. An acknowledgement does not change an identifier to verified. A decision needs a deliberate confirmation, matching identity facts, the current application version and a valid transition. It must return the exact recorded event. If the endpoint is absent, the list may still load but no decision can be posted from the updated panel. A missing receipt is an unknown result. Check the current status before any retry.

The separate legacy decision endpoint remains in the historical sources. The lab tests do not remove its existing authorisations. The wrapper is a review proposal and cannot guarantee enforcement for other clients. Extend neither the deployment grants nor the approved-routines list from this test.
