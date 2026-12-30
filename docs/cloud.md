# Architecture and deployment boundaries

## Judge demo

Cloudflare Pages serves the static demo. Eight fictional orders live in memory. Refreshing restores the fixture in src/demo.ts. The demo disables uploads and private backups. It needs no credentials. To reproduce it, run npm run build:demo and node preview-demo.mjs, then open http://127.0.0.1:4195/.

## Full application

React and TypeScript render the merchant workspace. Papa Parse converts order and credit CSVs into records. The matching engine compares references and integer kobo amounts. The ledger checks stable credit IDs across batches for the same receiving account. A seller must independently verify the payer and record a reason before approval. The packing export contains only approved IDs. Exports and downloaded backups need separate protection.

The local Node server defaults to SQLite and a simulated test mailbox. An owner can invite staff with limited roles in the full app. The API checks the session and workspace membership on each request, applies role restrictions and rejects stale revisions. The server encrypts ledgers and draft contents with AES-256-GCM. Metadata remains readable. Tenant separation relies on server authorization, not separate database logins.

## Public Google beta

The pilot uses Netlify Functions, Google OAuth with PKCE and Neon PostgreSQL over verified TLS. The public beta uses KOBA_REGISTRATION=public-google with KOBA_PILOT_EMAILS and KOBA_GOOGLE_ONLY unset. The default configuration remains restricted for independent installations. Google sign-in is the only enabled account method. Brevo and staff invitations are disabled in this pilot. The standalone app supports Brevo as a separate configuration. The pilot limits API request bodies to 4,000,000 bytes.

For an independent sandbox, provision a separate empty database using cloud/schema.sql. Create a non-admin login named kobapair_app and review cloud/privileges.sql before applying it. Use the restricted connection for DATABASE_URL. Store a fresh random 32-byte hexadecimal KOBA_KEY in a secret manager and back it up before initial use. Configure APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and KOBA_PILOT_EMAILS privately. Register the exact HTTPS origin followed by /oauth. Never copy credentials into the repository or client bundle.

Build with npm run build:netlify in a clean environment. Inspect the static assets and function archive for secrets before any upload. Keep the public demo and the account deployment separate. No banking integration or real settlement verification is included.
