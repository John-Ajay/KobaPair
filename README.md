# KobaPair

**SELDON’S HUB** / Beyond Tomorrow Summit Chapter 02 / FinTech

[Pitch deck](docs/KobaPair.pptx) | [Google signup](https://kobapair-pilot.netlify.app/#register) | [Video](https://youtu.be/tAg_2yC7uu8)

[Architecture](docs/cloud.md) · [Verification record](docs/verification.md)

[Try the public demo](https://kobapair-demo.pages.dev/) · [Open the workspace](https://kobapair-demo.pages.dev/#workspace) · [Merchant guide and architecture](docs/operations.md)

KobaPair helps Nigerian sellers decide which parcels to pack when customers pay by bank transfer. A seller compares orders with credits from one receiving account, investigates disputed matches and exports approved order IDs for the packer.

## What judges can try · 1 January 2027

Start with the [eight-order demo](https://kobapair-demo.pages.dev/#workspace). It resets on reload. The [account beta](https://kobapair-pilot.netlify.app/#register) opens a separate, private workspace with Google sign-in. Use fictional business records only.

Since the [31 December source snapshot](https://github.com/John-Ajay/KobaPair/tree/db01099), we added a privacy notice, beta terms and checks for common sensitive data in imports. Owners can now open **My businesses → Manage deletion** to download a reference copy, review what will be removed and cancel without deleting anything. Each owned workspace must be deleted separately before account closure. The final step requires identity verification and a typed confirmation. You can evaluate the payment workflow without deleting anything or signing in.

[Verification evidence](docs/verification.md) · [Deletion scope and recovery limits](docs/deletion.md)

## Try one decision in under two minutes

1. Choose **Try the demo**. Find Amaka and David. Both orders claim TX17 for ₦25,000. The sample statement has one such credit.
2. Open Amaka’s KP-1048. For this exercise, assume you independently confirmed her transfer. Tick the verification box, enter “Sample bank record confirms KP-1048” and select **Approve order**. Without that evidence, leave both orders pending.
3. David’s KP-1047 now shows **Unpaid**. In **Dispatch**, export the CSV. You should find KP-1048 alongside KP-1044, KP-1043 and KP-1041. The file omits customer names and payment details.
4. Reload to reset the eight fictional orders. The public demo disables imports and backups. No account or bank login is needed.

![KobaPair sample orders and review status](docs/workspace.png)

## Run the full app locally

Use Node 24 and npm. The default browser tests use Edge. Run these commands from the repository root.

```sh
npm ci
npm run build
npm start
```

Open [Create account](http://127.0.0.1:4196/#register) and request a code. In a second terminal run `npm run inbox` to read local test mail. Create a business, then select **New batch** with these fictional CSV examples in the two corresponding fields.

Orders

```csv
order_id,customer,reference,amount
SHOP-1,Ada,T100,25000
SHOP-2,Emeka,T100,25000
```

Credits

```csv
credit_id,reference,amount
BANK-1,T100,25000
```

Use one receiving account and consistent credit IDs across statements. The seller must check settlement and payer identity independently. KobaPair cannot authenticate receipts, detect reversals or recognize a transfer whose ID changes.

## How it works

React renders the workspace. Papa Parse reads CSV locally. [Matching rules](src/domain/batch.ts) compare references and integer kobo amounts. The [ledger](src/ledger.ts) checks saved allocations across batches. [Reports](src/Reports.tsx) keep detailed financial exports separate from the [packing list](src/packing.ts).

The local server uses Node and SQLite. The public Google-only beta uses Netlify Functions, Google OAuth and Neon PostgreSQL. Staff invitations and email login are disabled online. In the full local version, owners manage access for accountants, sales and dispatch. The default developer inbox simulates email on one computer. Use fictional data only. The server encrypts ledgers and draft contents. Metadata and exported backups remain readable. See [cloud setup](docs/cloud.md). See [account setup, roles and limitations](docs/accounts.md).

## Verify or develop

- `npm run dev` starts the Vite interface only. Use the built Node server for authentication.
- `npm run check` runs Vitest, all three builds and Playwright. Keep ports 4187, 4191 and 4230 free. For machines without Edge, install Chromium with `npx playwright install chromium` and set BROWSER_CHANNEL to chromium before running.
- For WebKit, install it with `npx playwright install webkit` and set WEBKIT to 1 before running `npm run e2e`.
- Public checks are opt-in. Set KOBAPAIR_LIVE to 1 and run `npx playwright test cloudflare-live` to exercise the hosted sample.
- `npm run build:demo` produces dist-demo. Run `node preview-demo.mjs` to inspect it locally. Only dist-demo belongs on the demo host.

## Credits

OpenAI Codex assisted with design, implementation, testing and documentation. See [third-party notices](public/credits.txt), [Inter](public/assets/inter-LICENSE.txt) and [Manrope](public/assets/manrope-LICENSE.txt). No reuse license has been selected for original project code.
