# BORVAT Seller Center

Approved professional seller-center design (Sam, 2026-12-20) implemented as real code on the isolated branch `design/seller-center-pro-20261220`.

- Synthetic demo data only. No production, publishing, payment, or external network calls.
- Sections: today board, products (11 branches, EAN-match-before-create add flow, bulk upload), orders (6 tabs incl. invoice requests), returns, customer messages, invoices, finance (3 tabs incl. commissions/DAC7), promos, ads, analytics (7 branches), performance (strikes/policy points), rewards, team, settings (4 groups).
- Run: `npm start` then open http://localhost:4173
- Test: `npm test` · Build: `npm run build` → `dist/`
- Three journeys: see `THREE-JOURNEYS-GUIDE.md`.
