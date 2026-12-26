# Cloudflare D1 store migration preview

Existing GitHub Pages and Cloudflare root/admin pages are unchanged. The Worker adds
`/d1-store` and `/d1-dashboard`, rendering the existing storefront and admin design
with the D1 backend. Deploy this repository's current main branch with the existing
Cloudflare Worker build configuration and DB binding. No R2 is needed.

- Sign in to `/d1-dashboard` with the configured Cloudflare owner password.
- Inspect 43 migrated products, imported offers, and two imported orders. Do not
  publish private order data or payment proofs in GitHub.
- Use "Exclude This Device" on each owner browser. New visits and reviews start
  from zero; earlier analytics are not migrated. QR loyalty is omitted in the D1
  preview. The old loyalty tables are not dropped.
- Guest checkout works with an optional shared name/city; Google customer OAuth
  is not migrated, and owner password changes remain in Cloudflare secrets.
- UPI receipts are private and require manual bank-credit verification; a receipt
  is not automatic payment confirmation. Receipt images are compressed.
- Test real deployment and customer flow, including an owner-controlled test
  order, before redirecting the primary store and admin URLs. Keep Supabase intact
  until cutover and reconcile any new orders recorded there since the last import.
- A public browser may see catalog and approved reviews, never customer details,
  unapproved feedback, private payment proof, or admin mutations.
- Locally run `node tests/d1-store.test.mjs` (Node 22+ with node:sqlite) for fixture
  checks. The fixture tests do not access live customer data or Cloudflare.
