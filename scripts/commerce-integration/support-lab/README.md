# Account support rehearsal

Run only on synthetic data. This directory is outside the migration tree. It provides no production migration, open registration, invitation, delivery entitlement, refund, tax invoice, transfer, customer email channel or legal dispute decision.

## Replay

From a disposable checkout with the pinned marketplace dependencies, set `BORVAT_TEST_PG_BIN` to a local non-root PostgreSQL 17 binary directory and `BORVAT_TEST_TEMP` to an absolute, private, writable test directory with a short path. Remove database and provider settings. No connection string is accepted.

```sh
node --import ./scripts/foundation/no-external-network.mjs --test --test-concurrency=1 \
  scripts/commerce-integration/support-lab/control.mjs \
  scripts/commerce-integration/support-lab/verify.mjs
```

The runner uses `initdb`, `postgres` and `pg_ctl` from the specified installation. Each case creates a new cluster, checks its data path, user, database, network settings and Unix socket, then shuts down and removes only its own test directory. Nothing listens on TCP. No existing database is used. The role and connection checks in the SQL candidate are an extra guard against accidental use elsewhere. They are not a substitute for controlled installation.

`fixture.mjs` pins the complete SHA-256 of each reviewed original before selecting specific table, helper and policy definitions. The cluster uses invented users, current-role functions, company memberships, profiles, orders and a deliberately narrow set of the earlier permissions. It omits unrelated triggers, imports and signup. The order control demonstrates the selected read policies. This is not a review of every historical write policy or the permissions of any host.

## Decisions checked in this lab

- The role and session are checked with every request. Support staff are separately rostered per channel with an expiry. In this lab the operator also holds a test administrator role. There is no automatic access for all administrators. An employee cannot inspect their own case, act for a connected merchant or handle a review of their own earlier answer.
- The customer may ask a general question, select a specific owned order line, or select a specific published base product before purchase. The quote is rechecked. A legacy seller ID is insufficient to identify a store. Only an independently recorded, still-matching binding enables consultation. No company or store is guessed. A video or bundle must never be treated as its base offer.
- Only a deliberately selected service prompt reaches the shop. The shop sees its own service ID, revision, request and replies. The buyer and shop have separate histories, queues and counters. BORVAT writes the response to the buyer. A literal copy of the shop response is rejected. The message check is supplemental. A human must still review every answer and catch paraphrases or indirect identifiers.
- Merchant assistance uses a second conversation with BORVAT, bound to the initiating representative, company and store. A valid GTIN is an optional reference on stock and catalogue questions. It is not proof of catalogue ownership. A restricted shop can raise an account question only.
- An action carries a fresh retry key and a revision for an existing case. A repeated command returns its original receipt only after access is checked again. The tests observe actual concurrent PostgreSQL backends waiting on each other, including a role revoked while a command waits. A local transaction verifies rollback. No action in this lab changes the order, a seller role, a return, an invoice or a merchant balance.
- The test limit of 40 events reserves room for an answer and closure. An active case per topic on the same article or purchase avoids accidental duplicates. Closing a conversation has no effect on a buyer's statutory rights.

Before any real use, require independent approval of the role design, identity and source provisioning, audit and retention, legal disclosures, moderation, staffing, redress, deletion, rate limits and management of confidential data. Replace the test roles and fixtures through a separate review. Never copy a test cluster into a real service. An additional protocol would be needed for managed notifications. No email address, mailbox alias, attachment, push notification or outbound message is supplied to another user here.

## Browser and client checks

Use the same isolated PostgreSQL tools. Provide absolute paths to a locally installed Playwright module (`PLAYWRIGHT_MODULE`), axe core script (`AXE_MODULE`) and browser (`BORVAT_TEST_EXECUTABLE` or `CHROMIUM_PATH` for Chromium). Choose `BORVAT_TEST_BROWSER` from `chromium`, `firefox` and `webkit`. Provide a private `BROWSER_EVIDENCE_DIR` for each run. Run in a disposable tree and keep the output private.

```sh
(
  cd apps/marketplace &&
  node --import ../../scripts/foundation/no-external-network.mjs --import tsx --test \
    scripts/support-boundary.test.ts scripts/support-lab.test.mjs
)
guard=./scripts/foundation/no-external-network.mjs
node --import "$guard" scripts/commerce-integration/build.mjs default --synthetic-site --support-lab
node --import "$guard" scripts/commerce-integration/route-fixture/site-browser.mjs --support-only
node --import "$guard" scripts/commerce-integration/build.mjs default --synthetic-site
BROWSER_EVIDENCE_DIR="$BROWSER_EVIDENCE_DIR/off" \
  node --import "$guard" scripts/commerce-integration/route-fixture/site-browser.mjs --help-off
```

The browser hits a loopback Nitro server. The harness answers the fixed `.invalid` SDK requests locally. It supplies invented identities and sessions. The support request itself runs against a new native PostgreSQL cluster. This is a test of the actual pages, SDK and function with simulated Auth and HTTP transport. Neither Supabase hosting nor email delivery is exercised. All other outbound requests are rejected and logged by resource type. Do not serve or distribute either synthetic build.

A lost reply, invalid payload, desk reassignment, revoked permission, duplicate action, different active user, independent review, filter change, translated preview and old purchase in a different shop are covered at their respective boundaries. A buyer can reload a confirmed ticket. A draft stays in component memory. Selecting another shop clears the draft. The ordinary build has localised guidance and no message submission. There is no background delivery worker.
