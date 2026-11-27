# Fieldhouse website (fieldhousetv.app)

The same app as the Mac version, hosted on Cloudflare behind a sign-in.

- **Everything behind sign-in.** Every request goes through the worker (`worker.js`) first.
  Without a valid session it serves only the sign-in and request-an-account page
  (`login-page.js`); the app, its data and the API are never sent.
- **Accounts.** People request an account; the admin approves or denies it on the app's
  **Admin** page. Passwords are stored as PBKDF2 hashes; sessions are HttpOnly, Secure cookies
  kept for 30 days. Denying or removing someone signs them out immediately.
- **User agreement.** Adding sources (add-ons, IPTV logins, playlists, stream links) and using
  the stream relay require accepting the agreement in `eula.js`. Each acceptance is recorded
  permanently (username, agreement version, time, IP address, country, device) and shown in
  Admin › Agreement log, with a CSV download. To change the agreement, edit `eula.js` and raise
  `version`; everyone is asked to accept the new version.
- **Saved data.** Each account's sources and settings are stored in the D1 database, encrypted
  with AES-GCM using the `DATA_KEY` secret, so they follow the person across devices.
- **Streams.** Most IPTV services use plain `http`, which an `https` page can't load, so the
  site relays streams through Cloudflare (`relay.js`).

## Setup and deploy

```bash
npx wrangler login        # once; opens Cloudflare's sign-in in your browser
node cloud/setup.mjs      # creates the database, encryption key and admin; deploys
```

The admin's temporary password is written to `cloud/ADMIN-TEMP-PASSWORD.txt` (never committed).
Sign in at https://fieldhousetv.app as `admin`, choose a new password, then delete the file.
Lost the admin password? `node cloud/setup.mjs --reset-admin` makes a new temporary one.

After code changes: `npm run web:deploy`.

## Testing locally

```bash
npx wrangler d1 execute fieldhouse --local --file cloud/schema.sql
node cloud/create-admin.mjs --local     # password in cloud/.local-admin-password.txt
npm run web:dev                         # http://localhost:8787
```

`.dev.vars` needs a `DATA_KEY=` line (any base64 32-byte key) and `FORCE_HTTPS=false` for local testing.
