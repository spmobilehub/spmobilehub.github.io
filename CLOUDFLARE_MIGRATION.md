# Cloudflare D1 storefront

GitHub Pages keeps the existing public URL https://spmobilehub.github.io/ and admin.html.
The storefront and admin use the deployed Cloudflare Worker API and private D1 DB binding;
no R2 or Supabase client is required. Only the exact GitHub Pages origin and the Worker
origin are allowed to use the browser API. Private requests require a short-lived signed
owner token. Preserve the old Supabase database for recovery and reconciliation.

- The live preview displayed 43 products and four independent flash sales. The admin login
  form loaded; owner sign-in and real payment/order submissions require owner verification.
- Imported orders remain in D1. New visits and feedback start fresh; the QR loyalty flow
  is removed. Customer Google OAuth is replaced by optional guest name/city.
- Use the Cloudflare admin password; rotate it under Variables and Secrets.
- Use Exclude This Device on owner browsers.
- Bank credit must be manually verified before approving a submitted UPI screenshot.
- Local fixture tests: node tests/d1-store.test.mjs.
