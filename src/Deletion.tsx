import { useEffect, useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { saveFile } from "./ledger";
import type { Workspace } from "./Accounts";
export type Target = {
  id: string | null;
  name: string;
  rev: number | null;
  expires?: number;
};
type Props = {
  user: string;
  google: boolean;
  pending?: Target | null;
  spaces: {
    id: string;
    name: string;
    rev: number;
    role: string;
    accepted: number;
  }[];
  api: (a: Record<string, unknown>) => Promise<any>;
  complete: (kind: string, id: string | null) => void;
};
export function Deletion({
  user,
  google,
  pending,
  spaces,
  api,
  complete,
}: Props) {
  const owned = spaces.filter((s) => s.role === "Owner" && s.accepted);
  const [choice, choose] = useState<Target | null>(null),
    [proof, verify] = useState(pending),
    [busy, setBusy] = useState(false),
    [error, say] = useState(""),
    [typed, setTyped] = useState(""),
    [ok, agree] = useState(false);
  const target = proof || choice,
    account = target?.id === null;
  const [expired, expire] = useState(false);
  useEffect(() => {
    expire(false);
    if (!proof?.expires) return;
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, proof.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [proof]);
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(
        (e as Error).message +
          " Reload to check the current status before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    choose(null);
    verify(null);
    agree(false);
    setTyped("");
    say("");
  }
  const send = (op: string, data = {}) =>
    api({ op, user, id: target?.id, rev: target?.rev, ...data });
  async function download() {
    if (account) {
      saveFile(
        "account.json",
        JSON.stringify({ user, spaces }, null, 2),
        "application/json",
      );
      return;
    }
    const s: Workspace = await send("read");
    if (s.role !== "Owner" || s.rev !== target?.rev)
      throw Error("The workspace has changed.");
    saveFile(
      "workspace.json",
      JSON.stringify(
        {
          name: s.name,
          category: s.category,
          contact: s.contact,
          book: s.book,
          drafts: s.drafts,
        },
        null,
        2,
      ),
      "application/json",
    );
  }
  return (
    <section className="erase" aria-label="Data and deletion">
      <h2>Data and deletion</h2>
      {!target ? (
        <details>
          <summary>Manage deletion</summary>
          <p>
            Only owners can delete a business. Delete each business you own
            before closing your account.
          </p>
          {owned.map((s) => (
            <button
              key={s.id}
              onClick={() => choose({ id: s.id, name: s.name, rev: s.rev })}
            >
              Delete workspace · {s.name} · {s.id.slice(-6)}
            </button>
          ))}
          <button
            disabled={owned.length > 0}
            onClick={() => choose({ id: null, rev: null, name: user })}
          >
            Delete my account
          </button>
        </details>
      ) : (
        <div inert={busy}>
          <h3>
            <Trash2 size={18} /> Delete {account ? "account" : "workspace"}?
          </h3>
          <strong>{target.name}</strong>
          {!account && (
            <p>
              Workspace ending {target.id!.slice(-6)} · Revision {target.rev}
            </p>
          )}
          <p>
            {account
              ? "This removes your KobaPair profile, sign-in link, memberships and invitations, and signs you out on all devices. Other owners’ business records and your Google account remain."
              : "Everyone loses access to this workspace. Its orders, credits, decisions, dispatch history, drafts and memberships will be permanently removed. Your account and other businesses stay."}
          </p>
          <p>
            There is no undo. Downloaded copies and provider recovery history
            may remain. Temporary security counters expire separately.
          </p>
          <button onClick={() => act(download)}>
            Download {account ? "account" : "workspace"} data
          </button>
          <p>
            Unencrypted JSON for reference only.{" "}
            {account
              ? "Contains your email and membership list."
              : "Includes your ledger and drafts. For a restorable ledger, use Backups first."}{" "}
            Keep the file private.
          </p>
          {!proof ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const password = new FormData(form).get("password");
                form.reset();
                void act(async () => {
                  const result = await send("beginDeletion", { password });
                  if (result.url) {
                    const u = new URL(result.url);
                    if (u.origin !== "https://accounts.google.com")
                      throw Error("Verification unavailable.");
                    location.assign(u.href);
                    return;
                  }
                  if (result.verified)
                    verify({ ...target, expires: result.expires });
                });
              }}
            >
              {!google && (
                <label>
                  Current password
                  <input
                    type="password"
                    name="password"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                  />
                </label>
              )}
              <button type="submit">
                <ShieldCheck size={16} />
                {google ? "Verify with Google" : "Verify password"}
              </button>
              <small>Verification alone does not delete anything.</small>
            </form>
          ) : expired ? (
            <p role="alert">Verification expired. Cancel and verify again.</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  const result = await send("finishDeletion", {
                    confirmation: typed,
                    understood: ok,
                  });
                  reset();
                  complete(result.deleted, target.id);
                });
              }}
            >
              <p role="status">
                Identity verified. Confirm within three minutes.
              </p>
              <label>
                Type DELETE {target.name}
                <input
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  required
                />
              </label>
              <label className="betaAgree">
                <input
                  type="checkbox"
                  required
                  checked={ok}
                  onChange={(e) => agree(e.target.checked)}
                />
                I understand this is permanent.
              </label>
              <button
                className="eraseConfirm"
                disabled={!ok || typed !== "DELETE " + target.name}
              >
                Permanently delete {account ? "account" : "workspace"}
              </button>
            </form>
          )}
          <button
            onClick={() =>
              proof
                ? act(async () => {
                    await send("cancelDeletion");
                    reset();
                  })
                : reset()
            }
          >
            Cancel deletion
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Checking your request…</p>}
    </section>
  );
}
