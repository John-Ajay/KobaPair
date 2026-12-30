# Private business workspaces

## Try it on one computer

Install Node 24 and run `npm ci`, `npm run build`, then `npm start`. Use [Create account](http://127.0.0.1:4196/#register) in a trusted browser. Use a fictional address such as owner@example.com and a unique test password.

1. Click **Send code**. In a second terminal in the project root run `npm run inbox`. On Windows, use `npm.cmd run inbox`. Alternatively open the newest .mail file in your Windows user profile’s .kobapair folder. The eight-digit code lasts ten minutes and allows five attempts. New codes replace older ones.
2. Enter the code and a password of 12–128 characters. Enter your name, business name and category. The current product supports NGN and one receiving account per business.
3. Open **New batch**, choose **Fill example**, preview and save. This puts three sample orders in your business. The independent [guest demo](http://127.0.0.1:4196/#workspace) has eight fictional orders and resets on reload. It never imports a browser ledger.
4. In the workspace select **Account** on desktop or the wallet icon on mobile. Invite a second fictional address. Open a separate browser profile and register with that address. Accept the invitation in **My businesses**. Existing users can sign in directly. Reload My businesses to check for new invites.
5. Use **Remove** to revoke a pending invitation or active membership. To change permissions, remove the old membership and invite again. Use **Sign out** from the account screen before leaving a shared computer. Visiting Home or the demo keeps the signed-in session.
6. Use **Forgot password?** on the sign-in page and read the new reset code in the local inbox. A successful reset ends the account’s previous server sessions.

The local inbox simulates delivery. Anyone with access to that OS account can read test mail and reset test accounts. It does not verify ownership of a real email address. Never use the local test inbox for real customers. Only fictional transactions should be used while piloting.

## Who sees what

| Role | Access |
|---|---|
| Owner | Create and restore batches, review and dispatch, download backups and reports, invite and remove staff, manage draft orders. |
| Accountant | Read financial records, review evidence, approve or undo eligible decisions, export reports and packing IDs. Cannot restore, change staff or mark handoff. |
| Sales | Create, edit by ID and remove draft orders. No access to the bank ledger. The owner exports drafts and imports them with credits, then clears processed drafts. |
| Dispatch | See approved order IDs across batches and confirm each handoff. The server withholds bank records and customers. |

Workspace links identify a business. Every protected operation requires a valid session and an accepted membership. A staff member cannot grant themselves access. Removing access cannot recall information already downloaded.

## Storage and recovery

The account server binds to 127.0.0.1 on port 4196. By default, Node SQLite stores the database under the current OS user's .kobapair directory, outside the repository. Set KOBA_DATA to a private persistent directory to override this. Ledger and draft content are encrypted. Metadata, downloaded JSON and local test mail remain readable. See [cloud and key management](cloud.md). Use OS access controls and encrypted storage. Never commit the directory. Local test message files remain on disk until removed.

The workspace stores at most four million serialized characters per ledger. Owner backups include ledger data only. They exclude users, staff, invitations and draft orders. Restore replaces ledger history. A restored file must match an existing receiving account alias. Verify its business independently before restoring. For whole-server recovery protect a consistent SQLite backup including accounts. Do not copy an active database as a substitute for a consistent backup.

Previous browser-only records stay separate. To migrate, export a trusted backup from the original browser profile and origin, create the intended business, then restore via Backups. Check order IDs and totals before further changes. The legacy build remains available via `npm run build:offline` and `npm run preview:offline` at port 4173.

## Server controls and provider setup

- The server uses salted scrypt passwords, random opaque sessions stored as hashes, HttpOnly SameSite cookies, same-origin JSON checks, login and code throttling, and eight-hour sessions. HTTPS mode adds Secure cookies. Password reset invalidates previous sessions. Rate counters persist in the database.
- Each mutation checks membership, role and workspace revision. Conflicting writes require a reload. Open workspaces check for server changes every 15 seconds and on focus. An open form or connection problem can require a reload. Check the saved state before retrying any interrupted operation. Staff drafts use last-save-by-ID within a current revision.
- The default loopback server supports separate browser sessions on this computer. Separate physical devices require an approved shared HTTPS host, persistent storage and a reverse proxy preserving the Host header. Do not expose a test server, local inbox or development Vite instance. The static guest host cannot run the account API.
- Supply secrets to the server process only. Leave SMTP_URL, MAIL_FROM, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET unset for local tests. The server does not automatically load .env files. Use a TLS-enabled SMTP transport for verification, reset and invitations. Set APP_ORIGIN to the exact HTTPS origin without a trailing slash. Production startup requires HTTPS, Neon, a separate encryption key, Brevo and Google credentials.
- Google sign-in appears only with both client credentials. Register the exact APP_ORIGIN plus /oauth callback. Google verifies identity through the authorization-code flow. Existing password accounts cannot be silently linked by matching an email. Use the original method for those accounts.
- Real Google authorization, external mail delivery, shared hosting, disaster recovery and physical phones need separate validation. Review provider quotas and privacy obligations before enabling external services. No external account or subscription is needed for the local test flow.
