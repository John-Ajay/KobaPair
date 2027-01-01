# Account and business deletion

## Owner journey

Open My businesses → Manage deletion in the account app. Choose the business by name and ID suffix. Download a private JSON reference copy if needed. For a restorable ledger use Backups separately. Confirm the correct identity with Google or the current password, type the displayed phrase exactly and acknowledge permanent loss. Verification alone never deletes data. Cancel to discard the proof.

Deleting a workspace removes the business, ledger, drafts, invitations and access for all members. An owner must remove each owned business separately before deleting their account. Closing an account removes its profile, login association, codes, sessions, invitations and memberships. Other owners retain their business records. Signing up again creates a new account. The Google account itself is unaffected.

This is deletion from active storage. Provider recovery snapshots and logs expire separately. Downloaded files and previously shared copies remain outside service control. Short-lived anti-abuse counters and opaque authorization state expire separately and are pruned on later activity. The guest demo has no business account.

## Controls and limits

Only authenticated same-origin JSON requests can start and finish deletion. Google uses the existing verified subject and email, nonce, state and PKCE. Google may reuse a signed-in session during account selection. This flow does not require a new Google password or additional factor. Password accounts use the existing password verifier. Identity checks are rate limited. The encrypted HttpOnly authorization expires after three minutes and is bound to the session, identity, operation and workspace revision. The server checks the exact confirmation and consumes the proof in the deletion transaction.

PostgreSQL grants execution of the scoped function to the application role. Direct deletion of users and spaces stays denied. The trusted API performs identity verification and binds the proof to the requested target. The SQL function checks the session, ownership, revision and proof existence. It is not a separate identity provider. Protect application credentials and never expose database access to clients.

## Release checklist

1. Obtain owner approval before changing infrastructure, publishing source or deploying. Use only free resources. Keep production secrets out of builds and logs.
2. Test cloud/deletion.sql on a disposable schema-only Neon branch with the existing restricted role. Use synthetic fixtures only. Check grants, negative cases and rollback. Stop if a free branch is unavailable or checks fail.
3. Apply the reviewed function and grants with the database owner. Verify the application role cannot directly delete users or spaces. The migration itself removes no business data.
4. Build locally and deploy the account app to Netlify and the updated guest policies to Cloudflare. Verify privacy links, guest isolation and Google cancellation. Use only explicitly authorized disposable identities and workspaces for destructive live tests. Check another session and an unrelated fixture.
5. For rollback, restore the previous app builds first, then revoke execution and remove only the new function if necessary. A code rollback cannot restore deleted records. Before any database restore, reconcile later deletion requests to prevent reintroducing erased accounts.
