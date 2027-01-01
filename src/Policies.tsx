import { useEffect } from "react";
import { ShieldCheck } from "lucide-react";
import { betaVersion } from "./beta";
import "./policies.css";
const titles = {
  "#privacy": "Privacy policy",
  "#terms": "Beta terms",
  "#support": "Privacy & support",
};
export function isPolicy(hash: string): hash is keyof typeof titles {
  return Object.hasOwn(titles, hash);
}
export function Links() {
  return (
    <div className="policyLinks">
      <a href="#privacy" target="_blank" rel="noopener noreferrer">
        Privacy policy
      </a>
      <a href="#terms" target="_blank" rel="noopener noreferrer">
        Beta terms
      </a>
      <a href="#support" target="_blank" rel="noopener noreferrer">
        Privacy & support
      </a>
    </div>
  );
}
export function Warning() {
  return (
    <div className="betaNote">
      <ShieldCheck size={19} aria-hidden="true" />
      <div>
        <strong>Public beta · Fictional data only</strong>
        <div>
          Use made-up names, orders and payments. Never upload real statements,
          customer details or credentials.
        </div>
        <Links />
      </div>
    </div>
  );
}
export function Agreement() {
  return (
    <label className="betaAgree">
      <input type="checkbox" required name="terms" value={betaVersion} />
      <span>
        I agree to the beta terms and will use fictional business records only.
      </span>
    </label>
  );
}
export function Policy({ route }: { route: keyof typeof titles }) {
  const title = titles[route];
  useEffect(() => {
    const old = document.title;
    document.title = title + " | KobaPair";
    window.scrollTo(0, 0);
    return () => {
      document.title = old;
    };
  }, [title]);
  return (
    <main className="policyPage">
      <article>
        <a href="/">
          <img src="/assets/logo-primary.svg" alt="KobaPair home" width="136" />
        </a>
        <p className="edition">SELDON’S HUB · PUBLIC BETA · 1 JAN 2027</p>
        <h1>{title}</h1>
        {route === "#privacy" ? (
          <>
            <p>
              SELDON’S HUB operates KobaPair. You can explore the demo without
              creating an account. Use a real sign-in account only for
              authentication. Use fictional business and customer information
              everywhere else.
            </p>
            <h2>What we use and why</h2>
            <p>
              We use your verified email and Google account identifier to sign
              you in. We use workspace names, owner aliases, categories,
              permissions, order records and decisions to provide the workspace
              you request. Our proposed lawful basis for these functions is
              performance of the beta agreement.
            </p>
            <p>
              We use session identifiers, sign-in state and rate-limit counters
              to protect accounts and prevent abuse. We rely on our legitimate
              interest in keeping the service secure. Hosts may process IP
              addresses and request metadata for delivery and security. We do
              not use the data for advertising.
            </p>
            <h2>Where data goes</h2>
            <p>
              Google handles Google sign-in. Netlify hosts the account app and
              processes requests. Neon stores workspace data in Frankfurt,
              Germany. Cloudflare hosts the guest demo. These providers may
              process data outside Nigeria. Cross-border safeguards are still
              under review. Only use test records.
            </p>
            <p>
              The public beta uses Google sign-in. Separate email-enabled builds
              may use Brevo to send codes and invitations. Authorized workspace
              members see records according to their roles. The guest demo uses
              temporary sample records. The separate offline edition stores
              unencrypted data in your browser until cleared.
            </p>
            <h2>Storage and retention</h2>
            <p>
              We encrypt saved ledgers and draft contents. Account emails,
              workspace metadata, membership and draft IDs remain readable to
              authorized systems. JSON backups and CSV exports are readable
              files. Keep them private and delete copies you no longer need.
            </p>
            <p>
              Essential sign-in cookies last up to five minutes for Google
              verification and eight hours for a session. Signing out ends that
              session. Expired database entries may remain until later sign-in
              activity clears them. Account and workspace records remain until
              deleted. Under My businesses, open Manage deletion. Owners must
              delete each owned workspace separately before closing an account.
              Closing an account removes memberships and sessions. Other
              businesses keep their records. Deletion cannot be undone in the
              app. Database recovery history is currently configured for six
              hours. Provider logs have separate retention periods. Downloaded
              copies stay under your control.
            </p>
            <h2>Your choices</h2>
            <p>
              Matching flags possible payment conflicts. A person reviews
              approvals. KobaPair cannot verify settlement or make a final
              shipping decision for you. You can question a result, request
              human review, access, correction, deletion, restriction or a
              portable copy, object to processing and withdraw any optional
              consent. You may complain to the{" "}
              <a href="https://ndpc.gov.ng/" rel="noreferrer">
                Nigeria Data Protection Commission
              </a>
              .
            </p>
            <p>
              <a href="#support">How to make a privacy request</a>
            </p>
          </>
        ) : route === "#terms" ? (
          <>
            <p>
              These terms apply to the free KobaPair beta operated by SELDON’S
              HUB. Only join if you can enter this agreement and are authorized
              to act for your workspace.
            </p>
            <h2>Use test records only</h2>
            <p>
              Use your own sign-in account and fictitious shop, order and
              payment data. Never enter a real bank statement, customer
              information, passwords, card details or verification codes into
              business records. Do not use this beta to release actual parcels
              or move money.
            </p>
            <h2>Your responsibilities</h2>
            <p>
              Secure your sign-in account, sign out on shared devices and
              protect exported files. Use only workspaces you are authorized to
              access. Do not interfere with the service or other users. We may
              restrict access to protect the service or respond to misuse.
            </p>
            <h2>Limits of the beta</h2>
            <p>
              KobaPair compares supplied records. It cannot authenticate
              receipts, verify who paid, confirm settlement or detect bank
              reversals. Reused payments may be missed if credit IDs change.
              Availability and recovery are not guaranteed. Restoring a backup
              can replace newer records.
            </p>
            <h2>Leaving the beta</h2>
            <p>
              You retain your rights in the records you provide. We process them
              to run and secure the service. You can stop using the beta and{" "}
              <a
                href={
                  ["demo", "offline"].includes(import.meta.env.MODE)
                    ? "https://kobapair-pilot.netlify.app/#account"
                    : "#account"
                }
              >
                manage deletion
              </a>{" "}
              or <a href="#support">request help</a>. Signing out does not erase
              saved data. Nothing here limits rights you have under applicable
              law.
            </p>
          </>
        ) : (
          <>
            <p>
              Contact SELDON’S HUB privately about access, corrections,
              deletion, restriction, exports, a suspected incident or a problem
              with KobaPair.
            </p>
            <h2>Start a private conversation</h2>
            <p>
              Open{" "}
              <a
                href="https://x.com/Seldon_thegreat"
                target="_blank"
                rel="noreferrer"
              >
                @Seldon_thegreat on X
              </a>{" "}
              and choose Message. X is a separate service and may require an
              account. Do not post a public reply. If messaging is unavailable,
              do not send information publicly.
            </p>
            <p>
              Start with “KobaPair privacy request” or “KobaPair support” and
              the type of help you need. Do not include account credentials,
              verification codes, bank details, customer names, screenshots or
              backup files.
            </p>
            <h2>What happens next</h2>
            <p>
              Requests are handled manually. We need to verify account ownership
              before releasing or changing information. A social media handle
              alone is not proof. We will explain the next step privately. For
              self-service deletion, open My businesses, choose Manage deletion
              and verify your identity.
            </p>
            <p>
              If you uploaded real data by mistake, stop using that workspace
              and request removal immediately. Do not send the records again.
            </p>
          </>
        )}
        <hr />
        <Links />
        <a href="/">Back to KobaPair</a>
      </article>
    </main>
  );
}
