# Browser-only edition

These instructions describe the legacy offline build. See [private business workspaces](accounts.md) for the account server and staff permissions.

## Working with batches

- Try the demo with fictional records. Changes to demo records are temporary. New batch accepts positive settled credit rows and order rows by file or pasted CSV. Use one account and unique order IDs across batches. Use the exact same bank credit ID when statements overlap. The app cannot confirm bank settlement, infer reversals or recognize the same transfer under a changed ID.
- Orders use order_id,customer,reference,amount. Credits use credit_id,reference,amount. Enter amounts in naira without grouping separators. Never use receipts alone to approve a claim.
- Reports can cover one batch or every saved batch. Previously allocated credits are excluded from unused balances. Unresolved value is the full value of open orders. Orders, unused credits and decision reasons export separately. Print can save a PDF through the system dialog.
- Dispatch exports only approved IDs. Confirm handoff separately. A handed-off order cannot be undone. Downloaded lists cannot be recalled.
- A dismissible top notification announces saves, decisions, handoffs and exports. It only runs in the open web app. Reduced motion is supported.

## Privacy and recovery

Use a trusted private device. Imported records and decisions persist as unencrypted local browser data. No bank connection, cloud recovery or device sync. Use one tab at a time. Browser quota applies, with an additional 4 million character cap. Backups → Download backup saves the full workspace in unencrypted JSON. Store it securely outside the project. Export after each session and before clearing site data or changing host. Restore checks the schema, account and allocation history before confirmation. Restore replaces all batches, so older backups can lose later decisions. Only load trusted files. Clearing local data does not remove downloads. Never publish customer data.

## Implementation

React and local assets render the workspace. Papa Parse reads CSV in the browser. src/domain/batch.ts owns integer-kobo matching and decisions. src/ledger.ts validates histories and derives blocks against allocations in other batches. src/Reports.tsx deduplicates shared bank IDs and provides CSV and print output. src/packing.ts restricts packing lists to safe IDs. Data changes are saved before UI state is updated. The stored ledger is not tamper-proof.

See the verification instructions in the [README](../README.md) for results and deployment conditions.
