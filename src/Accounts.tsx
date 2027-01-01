import { Deletion, type Target } from "./Deletion";
import { checkSample } from "./beta";
import { Agreement, Warning, isPolicy, Policy } from "./Policies";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, Store, LogOut } from "lucide-react";
import { Landing } from "./Landing";
import { saveFile, type Book } from "./ledger";
import { App } from "./main";
import "./accounts.css";
type Member = { email: string; role: string; accepted: number };
type Draft = { id: string; customer: string; ref: string; amount: number };
type Space = {
  rev: number;
  id: string;
  name: string;
  role: string;
  accepted: number;
};
export type Workspace = Space & {
  rev: number;
  book: Book | null;
  category: string;
  contact?: string;
  members: Member[];
  ready: string[];
  drafts: Draft[];
};
type Session = {
  pendingDeletion?: Target | null;
  googleIdentity?: boolean;
  user?: string;
  google: boolean;
  googleOnly?: boolean;
  restricted?: boolean;
  local: boolean;
  spaces: Space[];
};
export type Request = Record<string, unknown>;
export type Private = {
  space: Workspace;
  submit: (data: Request, done?: (space: Workspace) => void) => void;
  exit: () => void;
};
async function api(data: Request) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(18000),
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Start the KobaPair account server to sign in.");
  const r = await res.json();
  if (!res.ok)
    throw Object.assign(Error(r.error || "Request failed"), {
      status: res.status,
    });
  return r;
}
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
}
export function Accounts() {
  const [outcome, announce] = useState("");
  const [route, setRoute] = useState(location.hash),
    [session, set] = useState<Session>(),
    [space, open] = useState<Workspace>(),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [email, address] = useState(""),
    [team, manage] = useState(false);
  const [tabId] = useState(() => crypto.randomUUID());
  const serial = useRef(0),
    user = session?.user;
  const enter = (id: string) => {
    location.hash = "business/" + id;
  };
  const guest = route === "#workspace",
    privatePage = route.startsWith("#business/");
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      const error = e as Error & { status?: number };
      if ([401, 403, 409].includes(error.status || 0) && user) {
        open(undefined);
        set(undefined);
      }
      say(error.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    function navigate() {
      announce("");

      serial.current++;
      open(undefined);
      set(undefined);
      manage(false);
      say("");
      setRoute(location.hash);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    window.addEventListener("pageshow", resume);
    function resume(e: PageTransitionEvent) {
      if (e.persisted) location.reload();
    }
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("pageshow", resume);
    };
  }, []);
  useEffect(() => {
    if (!route || guest || isPolicy(route)) return;
    const key = ++serial.current;
    (async () => {
      try {
        const s: Session = await api({ op: "session" });
        if (key !== serial.current) return;
        if (s.user && privatePage) {
          const w = await api({
            op: "read",
            user: s.user,
            id: route.slice(10),
          });
          if (key !== serial.current) return;
          open(w);
        }
        set(s);
      } catch (e) {
        if (key === serial.current) say((e as Error).message);
      }
    })();
    return () => {
      serial.current++;
    };
  }, [route]);
  useEffect(() => {
    if (!user) return;
    let stopped = false;
    async function check() {
      if (stopped || busy || document.hidden) return;
      try {
        const s = space
          ? await api({ op: "ping", id: space.id, user })
          : await api({ op: "session" });
        if (stopped) return;
        if (space) {
          if (s.role !== space.role) throw Error();
          if (s.rev !== space.rev) {
            if (
              document.querySelector("dialog[open]") ||
              team ||
              document.activeElement?.matches("input,textarea,select")
            )
              throw Error();
            const fresh = await api({ op: "read", id: space.id, user });
            if (!stopped) open(fresh);
          }
        } else if (s.user !== user) throw Error();
      } catch {
        if (!stopped) {
          set(undefined);
          open(undefined);
          say("Your session or workspace changed. Reload to continue safely.");
        }
      }
    }
    const timer = setInterval(check, 15000);
    const channel = new BroadcastChannel("kp-auth");
    channel.onmessage = (event) => {
      if (event.data !== tabId) location.reload();
    };
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      channel.close();
      window.removeEventListener("focus", check);
    };
  }, [space, user, busy, team]);
  const broadcast = () => {
    const c = new BroadcastChannel("kp-auth");
    c.postMessage(tabId);
    c.close();
  };
  function submit(data: Request, done?: (space: Workspace) => void) {
    const key = serial.current;
    void run(async () => {
      if (data.op === "create")
        checkSample(data.name, data.category, data.contact);
      if (data.op === "draft") checkSample(data.order, data.customer, data.ref);
      if (data.op === "decision") checkSample(data.reason);
      const result = await api({
        ...data,
        user,
        id: space?.id,
        rev: space?.rev,
      });
      if (key !== serial.current) return;
      if (data.op === "logout") {
        open(undefined);
        set(undefined);
        broadcast();
        location.replace("/");
        return;
      }
      if (data.op === "ping") {
        if (result.rev !== space?.rev) {
          open(undefined);
          set(undefined);
          say("Records changed. Reload before exporting.");
        } else if (space) done?.(space);
        return;
      }
      if (data.op === "create") {
        enter(result.id);
        return;
      }
      if (space) {
        const next =
          result.rev !== undefined
            ? result
            : await api({ op: "read", id: space.id, user });
        if (key !== serial.current) return;
        open(next);
        done?.(next);
        if (result.warning) say(result.warning);
      }
    });
  }
  if (isPolicy(route)) return <Policy route={route} />;
  if (!route) return <Landing saved={false} accounts />;
  if (guest) return <App />;
  const notice = message && (
    <div className="accountError" role="alert">
      {message} <button onClick={() => location.reload()}>Reload</button>{" "}
      <a href="#account">My businesses</a>
    </div>
  );
  const saving = busy && (
    <div className="waitScreen" role="status">
      Working…
    </div>
  );
  const logout = (
    <button onClick={() => submit({ op: "logout" })}>
      <LogOut size={16} />
      Sign out
    </button>
  );
  if (space && !team && ["Owner", "Accountant"].includes(space.role))
    return (
      <>
        {notice}
        {saving}
        <div inert={busy}>
          <App
            key={space.id}
            remote={{ space, submit, exit: () => manage(true) }}
          />
        </div>
      </>
    );
  const register = route === "#register",
    reset = route === "#reset",
    code = ["#verify", "#recover"].includes(route);
  const title = register
    ? "Create your account"
    : reset
      ? "Reset your password"
      : code
        ? "Check your inbox"
        : "Welcome back";
  return (
    <div className="accountPage">
      <div className="accountBar">
        <a href="/">
          <img width="135" src="/assets/logo-primary.svg" alt="KobaPair" />
        </a>
        {user ? logout : <a href="#workspace">Try the demo ↗</a>}
      </div>
      {notice}
      {saving}
      <section className="accountCard" inert={busy}>
        <Warning />
        {outcome && <p role="status">{outcome}</p>}
        {!session ? (
          <p>{message ? "Account unavailable" : "Opening your account…"}</p>
        ) : !user ? (
          <>
            <LockKeyhole size={28} />
            <h1>{session.restricted ? "Private pilot" : title}</h1>
            {!session.restricted && register && (
              <p>
                Start with your own private workspace.{" "}
                {session.googleOnly
                  ? "Continue with Google to create your account or sign back in."
                  : "Verify your email or continue with Google. Use the same sign-in method each time."}
              </p>
            )}
            {!session.restricted && (register || route === "#account") && (
              <details>
                <summary>How we use your data</summary>
                <p>
                  We store your email, business details and team permissions to
                  run your workspace. Saved order ledgers and drafts are
                  encrypted. Authorized team members can see records for their
                  role. Exports are unencrypted. Never upload bank passwords or
                  card details.
                </p>
                <p>
                  Netlify hosts the app and Neon stores workspace data. Google
                  handles Google sign-in.{" "}
                  {!session.googleOnly &&
                    "Brevo delivers verification and invitation emails."}{" "}
                  Signing out ends your session and keeps your records.
                </p>
              </details>
            )}
            {session.restricted && session.googleOnly && (
              <p>
                Continue with your invited Google account. Use fictional orders
                and payments only.
              </p>
            )}
            {route === "#google-error" && (
              <p role="alert">
                Google sign-in failed. Use your original sign-in method.
              </p>
            )}
            {!session.googleOnly && code && (
              <p>
                Enter the eight-digit code for {email}. It expires in 10
                minutes. If eligible, you will receive a code.
              </p>
            )}
            {session.local && (register || reset || code) && (
              <p className="sandbox">
                Local testing only. Run npm run inbox in the app folder to read
                your code. No email is sent.
              </p>
            )}
            {!session.googleOnly && (
              <form
                key={route}
                onSubmit={(e) => {
                  const data = fields(e);
                  void run(async () => {
                    const op = register
                      ? "register"
                      : reset
                        ? "reset"
                        : route === "#verify"
                          ? "verify"
                          : code
                            ? "recover"
                            : "login";
                    await api({ ...data, op });
                    if (register || reset) {
                      address(data.email!);
                      location.hash = register ? "verify" : "recover";
                    } else {
                      broadcast();
                      if (location.hash === "#account") location.reload();
                      else location.replace("/#account");
                    }
                  });
                }}
              >
                {(register || route === "#verify") && <Agreement />}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    defaultValue={email}
                    maxLength={254}
                  />
                </label>
                {code && (
                  <label>
                    Verification code
                    <input
                      name="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      pattern="[0-9]{8}"
                    />
                  </label>
                )}
                {!register && !reset && (
                  <label>
                    {code ? "New password" : "Password"}
                    <input
                      name="password"
                      type="password"
                      autoComplete={code ? "new-password" : "current-password"}
                      required
                      minLength={12}
                      maxLength={128}
                    />
                    {code && <small>At least 12 characters</small>}
                  </label>
                )}
                <button className="primary">
                  {register || reset
                    ? "Send code"
                    : code
                      ? "Save password"
                      : "Sign in"}{" "}
                  <ArrowRight size={16} />
                </button>
              </form>
            )}
            {session.google && (session.googleOnly || (!code && !reset)) && (
              <form
                onSubmit={(e) => {
                  const data = fields(e);
                  void run(async () => {
                    const result = await api({
                      op: "google",
                      terms: data.terms,
                    });
                    const url = new URL(result.url);
                    if (url.origin !== "https://accounts.google.com")
                      throw Error("Sign-in unavailable.");
                    location.assign(url.href);
                  });
                }}
              >
                <Agreement />
                <button className="provider" type="submit">
                  Continue with Google
                </button>
              </form>
            )}
            {session.googleOnly && !session.restricted && (
              <div className="accountLinks">
                <a href={register ? "#account" : "#register"}>
                  {register ? "Sign in" : "Create account"}
                </a>
              </div>
            )}
            {!session.googleOnly && (
              <div className="accountLinks">
                {code && (
                  <a href={route === "#verify" ? "#register" : "#reset"}>
                    Request another code
                  </a>
                )}
                {route !== "#register" && (
                  <a href="#register">Create account</a>
                )}
                {route !== "#account" && <a href="#account">Sign in</a>}
                <a href="#reset">Forgot password?</a>
              </div>
            )}
          </>
        ) : !space ? (
          <>
            <Store />
            <h1>My businesses</h1>
            <p>{user}</p>
            {route === "#google-error" && (
              <p role="alert">
                Google verification failed or was cancelled. Use the same
                account and start again.
              </p>
            )}
            <Deletion
              key={user}
              user={user}
              google={!!session.googleIdentity}
              spaces={session.spaces}
              api={api}
              pending={session.pendingDeletion}
              complete={(kind, id) => {
                serial.current++;
                broadcast();
                set({
                  ...session,
                  user: id ? user : undefined,
                  spaces: id ? session.spaces.filter((s) => s.id !== id) : [],
                  pendingDeletion: null,
                });
                announce(
                  kind === "account"
                    ? "Account deleted. All sessions closed."
                    : "Workspace deleted. Other businesses are unchanged.",
                );
              }}
            />
            {session.spaces.map((s) => (
              <button
                className="businessRow"
                key={s.id}
                onClick={() =>
                  s.accepted
                    ? enter(s.id)
                    : void run(async () => {
                        await api({ op: "accept", id: s.id, user });
                        enter(s.id);
                      })
                }
              >
                {s.accepted ? s.name : "Accept invitation · " + s.name}{" "}
                <small>{s.role}</small>
                <ArrowRight size={16} />
              </button>
            ))}
            <h2>Create a business</h2>
            <form onSubmit={(e) => submit({ ...fields(e), op: "create" })}>
              <label>
                Owner name
                <input
                  name="contact"
                  required
                  maxLength={70}
                  autoComplete="off"
                  placeholder="Use a fictional owner alias"
                />
              </label>
              <label>
                Business name
                <input name="name" required maxLength={60} />
              </label>
              <label>
                Business category
                <input
                  name="category"
                  required
                  maxLength={50}
                  placeholder="Fashion, food, retail…"
                />
              </label>
              <p>One receiving account per business · Nigerian naira (NGN)</p>
              <button className="primary">Create workspace</button>
            </form>
          </>
        ) : (
          <>
            <a href="#account">← My businesses</a>
            <h1>{space.name}</h1>
            <p>
              {space.contact && space.contact + " · "}
              {space.category} · {space.role} · {user}
            </p>
            {team && (
              <button className="primary" onClick={() => manage(false)}>
                Return to workspace
              </button>
            )}
            {space.role === "Owner" && (
              <>
                <h2>Team access</h2>
                {space.members.map((m) => (
                  <div className="businessRow" key={m.email}>
                    <span>
                      {m.email}
                      <small>
                        {m.role}
                        {!m.accepted ? " · Pending" : ""}
                      </small>
                    </span>
                    {m.role !== "Owner" && (
                      <button
                        onClick={() => {
                          if (confirm("Remove access for " + m.email + "?"))
                            submit({ op: "remove", email: m.email });
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {!session.googleOnly && (
                  <form
                    onSubmit={(e) => {
                      const f = e.currentTarget;
                      submit({ ...fields(e), op: "invite" }, () => f.reset());
                    }}
                  >
                    <label>
                      Staff email
                      <input type="email" name="email" required />
                    </label>
                    <label>
                      Permission
                      <select name="role">
                        <option>Accountant</option>
                        <option>Sales</option>
                        <option>Dispatch</option>
                      </select>
                    </label>
                    <p>
                      Accountants see financial records and review payments.
                      Sales manages draft orders. Dispatch sees approved IDs and
                      confirms handoffs.
                    </p>
                    <button>Invite staff</button>
                  </form>
                )}
              </>
            )}
            {space.role === "Dispatch" && (
              <>
                <h2>Ready to pack</h2>
                {!space.ready.length && <p>No approved parcels yet.</p>}
                {space.ready.map((id) => (
                  <div className="businessRow" key={id}>
                    {id}
                    <button
                      onClick={() => {
                        if (confirm("Confirm handoff of " + id + "?"))
                          submit({ op: "ship", order: id });
                      }}
                    >
                      Mark dispatched
                    </button>
                  </div>
                ))}
              </>
            )}
            {space.drafts && space.role !== "Accountant" && (
              <>
                <h2>Sales drafts</h2>
                <p>
                  Save an order ID again to update it. The owner can export
                  drafts for New batch and supply matching credits separately.
                </p>
                {space.drafts.map((d) => (
                  <div className="businessRow" key={d.id}>
                    <span>
                      {d.id} · {d.customer}
                      <small>
                        {d.ref} · ₦{d.amount / 100}
                      </small>
                    </span>
                    <button
                      onClick={() => submit({ op: "discard", order: d.id })}
                    >
                      Discard
                    </button>
                  </div>
                ))}
                {space.role === "Owner" && space.drafts.length > 0 && (
                  <button
                    onClick={() =>
                      saveFile(
                        "drafts.csv",
                        [
                          "order_id,customer,reference,amount",
                          ...space.drafts.map((d) =>
                            [d.id, d.customer, d.ref, d.amount / 100]
                              .map(
                                (x) =>
                                  '"' +
                                  String(x)
                                    .replace(/^[=+@\-]/, "'$&")
                                    .replaceAll('"', '""') +
                                  '"',
                              )
                              .join(","),
                          ),
                        ].join("\r\n"),
                      )
                    }
                  >
                    Export drafts
                  </button>
                )}
                <form
                  onSubmit={(e) => {
                    const f = e.currentTarget,
                      d = fields(e);
                    submit(
                      {
                        ...d,
                        op: "draft",
                        amount: Math.round(Number(d.amount) * 100),
                      },
                      () => f.reset(),
                    );
                  }}
                >
                  {["order", "customer", "ref", "amount"].map((name, i) => (
                    <label key={name}>
                      {["Order ID", "Customer", "Reference", "Amount (NGN)"][i]}
                      <input
                        name={name}
                        required
                        type={i === 3 ? "number" : "text"}
                        min={0.01}
                        step="0.01"
                        maxLength={i === 0 ? 64 : 80}
                      />
                    </label>
                  ))}
                  <button className="primary">Save draft</button>
                </form>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
