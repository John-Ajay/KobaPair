# KobaPair beta privacy operations

Local release candidate · 1 January 2027 · Owner: SELDON'S HUB

## Scope

Use synthetic merchant data only. An actual Google email and subject identify each signed-in user. The guest demo has no login. Never request real banking or customer files for troubleshooting. The public privacy notice, beta terms and support pages use /#privacy, /#terms and /#support. They load without an account request. Review the notice on every provider or purpose change.

Terms version 2027-01-01.2 is checked at the start of Google authorization and bound to the short-lived state. Changing the version invalidates pending callbacks. Old GET /google bookmarks return to registration. Existing sessions remain valid until logout or expiry. This acknowledgement does not establish an independent marketing consent or a durable acceptance record. Do not add analytics or marketing to this release.

## Retention register

| Category | Present behavior | Required owner action |
|---|---|---|
| OAuth state | Five minutes, single use. Later attempts prune expired rows. | Check clean-up separately from expiry. |
| Sessions | Eight hours. Logout removes the current session. Login prunes expired sessions. | End all affected sessions when handling compromise. |
| Rate-limit counters | Time-limited. Expired rows pruned on later rate-limited activity. | Do not treat expiry as physical deletion. |
| Identity, workspace, memberships, decisions and drafts | Retained until owner deletion or verified manual removal. No scheduled purge. | Review at beta closure and monthly while running. Document purpose, review date and owner. Obtain approval before removal. |
| Exports | Readable files outside the service. | Ask owners to remove unnecessary copies from devices and shared locations. |
| Recovery history | Six-hour Neon setting observed on 1 January. No independent restore guarantee. | Verify again before release. Record removals to reapply before reopening a restored database. |
| Support messages and provider logs | Provider-controlled periods not verified. | Confirm retention and a non-social contact channel before production. Avoid copying messages into analytics, issue trackers or public repos. |

## Handling a privacy request

1. Accept a private request type only. Assign a random case ID. Store case ID, request date, class, due date, status and reviewer in a restricted register outside Git. Do not retain screenshots, credentials or bank records.
2. Acknowledge privately, establish the applicable deadline promptly, and assign a reviewer. An X handle does not establish identity. Never ask for verification codes. Require independent verification of the signed-in identity and workspace authority before acting. If verification is unavailable, escalate and do not disclose data.
3. Identify the requested scope and other affected people. For access or portability, exclude other users' records. Use a verified private delivery route. For correction or objection, record the decision, basis and available review route.
4. For erasure, distinguish membership removal, a single workspace and the entire identity. Check for co-owners, retention obligations and outstanding cases. Explain the consequences and confirm scope before irreversible work. Prefer self-service deletion under My businesses. For assisted requests, verify identity independently. Obtain explicit authorization and use a separately tested transactional process. Never remove the shared encryption key to delete one account.
5. Verify removal, access revocation, provider retention and backup treatment. Communicate actual outcomes and exceptions. Record the minimum closure evidence. Advise of the NDPC complaint route. Review and minimize case records at closure.
6. For suspected exposure, stop additional collection, notify the operator immediately, preserve minimal evidence and assess harm and notification deadlines with qualified advice. Do not wait for a routine review. Avoid redistributing records.

## Release gates

Confirm controller identity and place of business, lawful bases and legitimate-interest assessment, cross-border safeguards, processor terms, exact retention windows, a monitored private support channel and ownership verification. Validate the public notice and terms with qualified Nigerian privacy counsel. Review Nigeria Data Protection Act 2023 sections 24–27, 34–43 and 46, and the NDPC General Application and Implementation Directive 2025.

Run staged tests with synthetic data. Deploy matching account frontend and function together only after approval. Test using a separate Google account and confirm both app and demo routes. Roll back the matching pair if necessary. Do not use a production database for tests.
