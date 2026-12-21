# Local shipping configuration review

Run from the repository root with Node 24, the installed marketplace dependencies and the [private PostgreSQL harness](../inventory-lab/README.md). Set the absolute paths for an unprivileged user. No database URL, credential, desktop or seller account is required.

```sh
export BORVAT_TEST_PG_BIN=/absolute/path/to/postgresql/17/bin
export BORVAT_TEST_TEMP=/absolute/path/to/private-temporary-directory
node --import ./scripts/foundation/no-external-network.mjs --test \
  scripts/commerce-integration/shipping-lab/control.mjs \
  scripts/commerce-integration/shipping-lab/verify.mjs
```

Each scenario creates and removes its own Unix-socket cluster. The run on PostgreSQL 17.12 uses 14 whole-file hashes and an explicit allowlist of reviewed sections in [inputs.mjs](inputs.mjs). The sections cover identity checks, select policies, catalogue relations, classifications, price intervals, shipment tables and the private historical calculation. The companies, assignments and users are synthetic. Warehouse dependencies are skeletal. The harness omits unrelated guards, lifecycle triggers, grants and data changes. Deliberately incomplete records exercise defensive reading. They are no evidence that normal data entry could create the same states.

## Two independent paths

- [control.mjs](control.mjs) invokes the unmodified internal historical function as the disposable cluster owner. The original owner and permissions remain intact. Even the test service role and the new reader lack schema usage and execution. Cases cover the exact Amsterdam cutoff, one microsecond later, both DST transitions, three calendar roles, scope and handling. A calendar result still resolves with no price rule or no package in this fixture. It carries no commercial decision.
- [shipping-check-v1.sql](shipping-check-v1.sql) is a read-only candidate outside the deployment migrations. It never uses the historical function. Installation requires the named temporary owner, empty listen addresses, a fresh isolated reader and a fixture transaction marker. API execution in the test requires the authenticated actor, seller role, active membership, catalogue read permission and the exact active shop. The procedure has an empty search path and a dedicated role with no login, no inheritance, no bypass and only column-level reads. The test verifies that it cannot read charges, rates, blackout reasons, labels, addresses or support mail.

One stable statement covers one product at a time in NL, BE, DE and FR. A barcode must canonicalize to a valid 14-place GTIN. Only exact string forms of length 8, 12, 13 and 14 may agree. Even an exact SKU lookup is withheld if its other codes are invalid or assigned to another SKU. A numeric SKU has a separate mode. The narrow SKU entry accepts up to 120 ASCII letters, digits, dot, slash, underscore or hyphen, starting with a letter or digit. The catalogue remains a separate route for other identifiers.

The four cards distinguish a current gross EUR item price, an approved product classification and one structural shipping observation. Intervals use an exclusive end. The observation expires within 60 seconds or earlier at a known applicable boundary. Membership is checked at the statement snapshot. This design cannot continuously observe a revocation while a response is displayed. The browser discards a late, hidden or expired reading. A fresh request must pass again.

A simple single-unit parcel can be checked against one eligible origin and one assignment. Several possibilities require a human choice. The procedure checks the first structural tier in the existing store-exact, store-country, platform-exact and platform-country order. Ties are left unresolved. It checks matching profiles and services, seven-day schedules, a supported handover and the three assigned calendar roles. A weight or dimension above the historical limit, a special class, a volumetric card or several packages needs a separate review. Bulky does not imply pallet. No missing rule or lane is treated as a forbidden destination.

The response contains no charge, final tax, delivery date, warehouse name, shipping label or carrier. It never books a service, creates a shipment or updates stock. The seller still needs an applicable quote, complete tax rules and authorized delivery evidence before any customer commitment. This RPC is absent from the hosted routine allowlist. It requires separate scope and permission review before a deployment decision.

## Query cost

With 10,053 synthetic items the initial form join took 725–812 ms for the three observed barcode calls. A folded code near the end also traversed the SKU table. The corrected lookup computes at most four candidates first. A narrower row policy allows use of the existing per-company folded-code index. It uses two selectors initialized and restored by the function, in addition to the membership check. A caller cannot gain rights through either selector. The pooled-connection case checks restoration after success, misses, tenant switches and exceptions.

The later five reads took 7.71–20.24 ms on this machine. Sizes were 816–827 JSON bytes. [verify.mjs](verify.mjs) checks the result, transferred body bound and row counters for hits at each end and for misses. Counters use a before and after difference in each transaction. The test avoids a hardware-dependent timing assertion. See `shipping-view-e`, `shipping-seeks-sku-before` and `shipping-view-f` in the [review ledger](../../../docs/commerce-integration/2026-12-20-seller-journeys/evidence/commands.json). Run against representative data and policies before assuming field performance.
