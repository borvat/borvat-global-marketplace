# BORVAT Seller Center — approved design (isolated)

Approved by Sam on 2026-12-20 («اي اعتمديها») after studying bol Partnerplatform
sections, branches and mechanisms read-only. This is the professional design
package on an isolated branch: **synthetic data only, no production, no
publishing, no payment, no real seller/customer data.**

## Contents

- `index.html` — interactive design, all sections/branches/mechanisms:
  today command board, products (11 branches, add-product with EAN match
  before creation, 5-step wizard, bulk upload), orders (6 tabs), returns,
  customer messages (SLA + templates), invoices & invoice requests
  (issue / upload PDF / credit notes), finance (3 tabs: predictive finance,
  commissions, DAC7), promotions, ads («sponsored ≠ first»), analytics
  (7 branches), performance (quality score, strikes, policy points),
  rewards (gold earned, not bought), team permissions matrix,
  settings (4 groups). Desktop + mobile layouts.
- `THREE-JOURNEYS-GUIDE.md` — practical guide for three journeys:
  edit a trial offer, open an order and act on it, open a return linked
  to its order.

Screenshots (desktop/mobile) are kept with the design package outside the
repository (binary files are not part of this snapshot push).

## Rules carried into implementation

- Task → financial impact → one action, like the studied reference,
  with BORVAT's own identity (wordmark uppercase, only the V red);
  no bol logo or colours.
- Every section/branch/button must match the approved design in every
  small and large detail; any difference is rejected.
- Synthetic data only until a separate approval for real data/production.
