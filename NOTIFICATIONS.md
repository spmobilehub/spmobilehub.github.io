# Owner order notifications

This update uses Android Chrome Web Push (FCM) and the existing private Cloudflare D1 binding. No paid notification provider, new account, database reset, or changes to product data are required. It is best-effort delivery, subject to browser/device settings and Cloudflare free-tier limits.

Deployment:
1. Build the same complete static asset directory used by the existing Worker, including updated admin.html and sw.js. Deploy the Worker modules from this commit with the existing wrangler.jsonc and existing D1 binding, retaining SP_ADMIN_PASSWORD and SP_SESSION_SECRET. Do not reset or reseed the database. Deploy the Worker before publishing the updated GitHub Pages admin.
2. In Chrome on the owner's Android phone, open https://spmobilehub.github.io/admin.html, sign in, tap Enable notifications and then Allow. Tap Send test alert. Confirm the physical notification appears with the site closed or in the background. A server-accepted test alone is not proof of device delivery.
3. Verify with explicitly designated test COD and repair requests, and optionally UPI proof, then mark them cancelled. Duplicate request IDs do not send another alert. Existing pending orders are not replayed. Only new website orders and bookings trigger alerts.
4. Disable on this device removes its endpoint from D1 and unsubscribes locally. Keep Chrome notifications enabled and internet connected; Android battery restrictions or Do Not Disturb may delay/silence them.

The first enable generates a stable VAPID key stored in a private D1 table. Only signed-in owner RPCs can register, test or disable devices; the subscription endpoint is restricted to Android Chrome FCM. The encrypted push payload contains just request kind and ID. No customer contact, address, or payment proof is transmitted in notifications. A failed push must not fail order submission.

Optional Telegram: only after owner consent and bot setup, configure encrypted Worker secrets SP_TELEGRAM_BOT_TOKEN and SP_TELEGRAM_CHAT_ID. The owner must start the bot and confirm the intended private chat ID. Do not commit tokens or chat IDs to GitHub or expose them in frontend code. The default is off. Alerts contain only the request type and admin link. Test after configuration.

Local regression: node tests/d1-store.test.mjs (Node 24). Includes a synthetic FCM transport that independently decrypts the push payload and verifies the VAPID signature. No real checkout or push endpoint is used.
