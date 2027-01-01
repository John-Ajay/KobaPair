import { Links } from "./Policies";
import {
  ArrowUpRight,
  Check,
  ShieldCheck,
  PackageCheck,
  Layers3,
  ArrowRight,
} from "lucide-react";
export function Landing({
  saved,
  accounts,
}: {
  saved: boolean;
  accounts?: boolean;
}) {
  return (
    <div className="site">
      <div className="mast">
        <img src="/assets/logo-primary.svg" alt="KobaPair" />
        <a href={accounts ? "#account" : "#workspace"}>
          {accounts ? "Sign in" : saved ? "Resume workspace" : "Open workspace"}{" "}
          <ArrowUpRight size={17} />
        </a>
      </div>
      <section className="hero5">
        <div>
          <div className="eyebrow">
            <i /> FOR TRANSFER-BASED BUSINESSES
          </div>
          <h1>
            One transfer.
            <br />
            Two claims.
            <br />
            <em>
              Which parcel
              <br />
              leaves?
            </em>
          </h1>
          <p>
            Match bank credits to orders, catch competing claims and give your
            packer a list you’ve approved.
          </p>
          {accounts && (
            <div className="betaSample">
              Public beta · Use fictional orders and payments only
            </div>
          )}
          <div className="actions">
            <a href="#workspace">
              {saved ? "Continue reviewing" : "Try the demo"}{" "}
              <ArrowRight size={18} />
            </a>
            {accounts ? (
              <a href="#register">
                Create account <ArrowRight size={18} />
              </a>
            ) : (
              <button
                onClick={() =>
                  document
                    .querySelector("#steps")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                How it works ↓
              </button>
            )}
          </div>
        </div>
        <div className="art">
          <div className="slip">
            <div className="row">
              <img src="/assets/mark-primary.svg" width="32" alt="" />
              <small>SAMPLE TRANSFER</small>
            </div>
            <h2>₦25,000.00</h2>
            <small>Transfer TX17 · Two claims</small>
            <hr />
            {["Amaka Okafor", "David Musa"].map((n, i) => (
              <div className="row person" key={n}>
                <span className="avatar">{i ? "DM" : "AO"}</span>
                <div>
                  <b>{n}</b>
                  <small>KP-104{8 - i}</small>
                </div>
                <span className="badge Conflict">Conflict</span>
              </div>
            ))}
            <hr />
            <div className="row">
              <strong>Hold both parcels</strong>
              <ShieldCheck />
            </div>
          </div>
          <div className="float">
            <Check size={18} /> You decide what ships.
          </div>
        </div>
      </section>
      <section id="steps">
        <h2>From statement to packing list.</h2>
        <div className="steps">
          {[
            [
              Layers3,
              "Bring your records",
              import.meta.env.MODE === "demo"
                ? "Explore eight fictional orders and their sample bank credits."
                : "Paste or import orders and settled NGN credits in CSV format.",
            ],
            [
              ShieldCheck,
              "Check every claim",
              "See competing claims and previously used credit IDs before you approve.",
            ],
            [
              PackageCheck,
              "Hand off the right orders",
              "Export approved order IDs without sharing bank details.",
            ],
          ].map(([I, title, desc]) => {
            const Icon = I as typeof Check;
            return (
              <article key={String(title)}>
                <Icon />
                <h3>{String(title)}</h3>
                <p>{String(desc)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <footer>
        <h2>
          {accounts
            ? "Your business has its own workspace."
            : "Your records stay in your browser."}
        </h2>
        <p>
          {accounts
            ? "Use fictional records only, including in private workspaces."
            : import.meta.env.MODE === "demo"
              ? "Sample data only. Refresh to reset your decisions."
              : "No bank login or cloud sync. Keep private backups safe."}{" "}
          KobaPair compares your records and cannot verify settlement with a
          bank.
        </p>
        <a href={accounts ? "#register" : "#workspace"}>
          {accounts ? "Create account →" : "Open KobaPair →"}
        </a>
        <Links />
      </footer>
    </div>
  );
}
