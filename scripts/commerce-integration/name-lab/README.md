# Account trading name rehearsal

This is a PostgreSQL candidate for local review. It lives outside the hosted migrations. The test accepts an installed, pinned PGlite package and creates a fresh memory database. It cannot accept a connection string.

```sh
PGLITE_PACKAGE_DIR=/path/to/node_modules/@electric-sql/pglite \
  node --import ./scripts/foundation/no-external-network.mjs \
  --test scripts/commerce-integration/name-lab/verify.mjs
```

Use version 0.6.3. The harness verifies complete file hashes, then reads only named sections. These cover the original profile, role and product policies, including the later change limiting profile reads to the owner, the draft fix and the approval guard. Authentication, membership, application and legal identity prerequisites are synthetic. No upstream fixture cleanup or hosted SQL is run.

## Boundaries

* The owner control demonstrates why selecting just the trade name from a private profile gives a buyer no attribution. Keep that privacy policy.
* The candidate starts with **no** choices. The owner sees an earlier saved label privately. Publishing requires an explicit confirmation, a current seller role, an active membership and an approved application and legal identity for the same company. The profile timestamp, prior label and consent revision must still match. One transaction records the choice and the matching profile field. A lost response is checked by reading owner state again.
* The public call accepts one to fifty distinct seller IDs. It returns only matching IDs and chosen names for accounts with a currently published listing. Changing a private profile alone cannot add a label. A stale tab cannot overwrite a withdrawal. The owner may withdraw after losing eligibility.
* No private record is a fallback. A missing function keeps the name controls unavailable and public cards unattributed. The catalogue, saved items, comparison and account assistant use the same narrow projection.
* These names apply to the **whole legacy account**. They never identify a specific warehouse, legal invoice issuer or verified shop. Multiple companies must use store-bound offers for that distinction. Name checks reject obvious contact strings and the stored personal name. They cannot establish rights to a trade name or detect every disguised contact. A review of names and display policy is still required.

Before any hosted use, verify actual roles, privileges, owner, row policies, approvals, indexes, locale, response caching, audit retention and withdrawal behaviour with independent accounts. No existing profile is imported. This exercise grants no hosted authority.
