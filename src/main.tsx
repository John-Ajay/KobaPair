import { Warning, Policy, isPolicy } from "./Policies";
import { betaError, checkBook } from "./beta";
import { Accounts, type Private, type Request } from "./Accounts";
import { Reports, cash as money } from "./Reports";
import { Landing } from "./Landing";
import {
  type Book,
  view,
  validate,
  key,
  restore,
  append,
  saveFile,
} from "./ledger";
import { ChartColumn, HardDrive, House, X } from "lucide-react";
import type { Batch } from "./domain/batch";
import { createRoot } from "react-dom/client";
import { useState, useRef, useEffect } from "react";
import { ImportDialog } from "./ImportDialog";
import {
  LayoutGrid,
  ReceiptText,
  Search,
  Package,
  RotateCcw,
  Wallet,
  CircleCheck,
  ChevronRight,
  Menu,
} from "lucide-react";
import { review, decide } from "./domain/batch";
import { demo } from "./demo";
import { download } from "./packing";
import "./style.css";
import "./stage5.css";
const accounts = !["demo", "offline"].includes(import.meta.env.MODE);
const pages = {
  Overview: LayoutGrid,
  Orders: ReceiptText,
  Review: Search,
  Dispatch: Package,
  Reports: ChartColumn,
  Backups: HardDrive,
};
type Page = keyof typeof pages;
const compactAlerts: Record<string, string> = {
  "Reload to refresh history": "Reload needed",
  "Changes not saved": "Not saved",
  "Batch saved on this device": "Batch saved",
  "Batch switched": "Switched",
  "Private backup downloaded": "Backup saved",
  "Local history cleared": "History cleared",
  "Backup restored": "Restored",
  "Packing list exported": "List exported",
  "Order approved": "Approved",
  "Approval undone": "Undone",
  "Parcel dispatched": "Dispatched",
  "Report exported": "Report saved",
};
export function App({ remote }: { remote?: Private }) {
  const publicDemo = !remote && import.meta.env.MODE !== "offline";
  const owner = remote?.space.role === "Owner";
  const name = remote?.space.name;
  const [stale, lock] = useState(false);
  const [limit, showMore] = useState(100);
  const [route, routeTo] = useState(location.hash);
  const [message, tell] = useState({ text: "", id: 0 });
  const notify = (text: string) =>
    !deferred && tell((m) => ({ text, id: m.id + 1 }));
  useEffect(() => {
    const t = setTimeout(() => tell((m) => ({ ...m, text: "" })), 4300);
    return () => clearTimeout(t);
  }, [message.id]);
  const raw = useRef<string | null>(null);
  const [issue, error] = useState("");
  const [book, update] = useState<Book | null>(() => {
    if (remote) {
      raw.current = remote.space.book
        ? JSON.stringify(remote.space.book)
        : null;
      return remote.space.book;
    }
    if (publicDemo) return null;
    try {
      raw.current = localStorage.getItem(key);
      return raw.current ? restore(raw.current) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (remote) {
      const saved = remote.space.book;
      raw.current = saved ? JSON.stringify(saved) : null;
      update((current) =>
        saved && current && saved.batches[current.active]
          ? { ...saved, active: current.active }
          : saved,
      );
    }
  }, [remote?.space.rev]);
  const [sample, setSample] = useState(!book && !remote);
  const [fixture, loadDemo] = useState(demo);
  const batch: Batch = sample
    ? fixture
    : book
      ? view(book)
      : { orders: [], credits: [], events: [] };
  useEffect(() => {
    const onOtherTab = (e: StorageEvent) => {
      if (e.key === key || e.key === null) {
        lock(true);
        error("History changed in another tab. Reload before continuing.");
        notify("Reload to refresh history");
      }
    };
    if (publicDemo || remote) return;
    window.addEventListener("storage", onOtherTab);
    return () => window.removeEventListener("storage", onOtherTab);
  }, []);
  let deferred = false;
  const save = (next: Book | null, command?: Request) => {
    if (remote) {
      if (!next) throw Error("A workspace cannot be erased here.");
      validate(next);
      deferred = true;
      remote.submit(
        command ?? { op: "replace", book: next, fictional: true },
        (fresh) => {
          deferred = false;
          const confirmed = { ...fresh.book!, active: next.active };
          raw.current = JSON.stringify(confirmed);
          update(confirmed);
          error("");
          notify(
            command?.op === "ship"
              ? "Parcel dispatched"
              : command?.op === "decision"
                ? "Decision saved"
                : "Batch saved",
          );
        },
      );
      return;
    }
    if (publicDemo) throw Error("Demo is session only");
    const value = next ? JSON.stringify(validate(next)) : null;
    if (localStorage.getItem(key) !== raw.current)
      throw Error("Workspace changed in another tab. Reload before editing.");
    if (value && value.length > 4000000)
      throw Error("Workspace too large. Save a backup first.");
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      throw Error(
        "Browser storage unavailable or full. No changes saved. Download a backup before making space.",
      );
    }
    raw.current = value;
    update(next);
    setSample(!next);
    error("");
  };
  function commit(next: Batch) {
    if (sample || !book) {
      loadDemo(next);
      return;
    }
    const clean = { ...next };
    delete clean.blocked;
    const event = next.events.at(-1);
    const ship = (next.shipped?.length ?? 0) > (batch.shipped?.length ?? 0);
    save(
      {
        ...book,
        batches: book.batches.map((b, i) => (i === book.active ? clean : b)),
      },
      ship
        ? { op: "ship", order: next.shipped?.at(-1) }
        : {
            op: "decision",
            index: book.active,
            order: event?.order,
            reason: event?.reason,
            action: event?.action,
            checked: true,
          },
    );
  }
  function attempt(fn: () => void) {
    try {
      fn();
    } catch (e) {
      dialog.current?.close();
      error((e as Error).message);
      notify("Changes not saved");
    }
  }
  const [page, change] = useState<Page>("Overview"),
    [open, toggle] = useState(false),
    [query, search] = useState(""),
    [tab, filter] = useState("All"),
    [id, select] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const changeRoute = () => {
      if (location.hash === "#workspace" && book) setSample(false);
      toggle(false);
      change("Overview");
      filter("All");
      search("");
      routeTo(location.hash);
      select("");
      scrollTo(0, 0);
    };
    window.addEventListener("hashchange", changeRoute);
    return () => window.removeEventListener("hashchange", changeRoute);
  }, [book]);
  useEffect(() => {
    showMore(100);
  }, [page, tab, query, batch.orders]);
  useEffect(() => {
    const hide = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        toggle(false);
        document.getElementById("menu")?.focus();
      }
    };
    document.addEventListener("keydown", hide);
    return () => document.removeEventListener("keydown", hide);
  }, [open]);
  if (stale)
    return (
      <div className="wrap">
        {remote && <Warning />}
        <h1>Workspace updated in another tab</h1>
        <p>Reload to see the latest decisions before editing or exporting.</p>
        <button onClick={() => location.reload()}>Reload workspace</button>
      </div>
    );
  if (!remote && isPolicy(route)) return <Policy route={route} />;
  if (!remote && route !== "#workspace") return <Landing saved={!!book} />;
  const extra = page === "Reports" || page === "Backups";
  const rows = review(batch),
    ready = rows.filter((r) => r.status === "Approved"),
    shipped = rows.filter((r) => r.status === "Dispatched"),
    pending = rows.filter(
      (r) => r.status !== "Approved" && r.status !== "Dispatched",
    ),
    selected = rows.find((r) => r.id === id);
  const base =
    page === "Review"
      ? pending
      : page === "Dispatch"
        ? [...ready, ...shipped]
        : rows;
  const conflicts = pending.filter((r) => r.status === "Conflict"),
    candidates = pending.filter((r) => r.status === "Candidate");
  const visible = base.filter(
    (r) =>
      (tab === "All" || tab === r.status) &&
      [r.id, r.ref, r.name]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const total = (list: typeof rows) =>
    money(list.reduce((n, r) => n + r.due, 0));
  function go(p: Page) {
    change(p);
    toggle(false);
    filter("All");
    search("");
  }
  function inspect(key: string) {
    select(key);
    dialog.current?.showModal();
  }
  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="true">
        {message.text && (
          <button
            title="Dismiss notification"
            aria-label={message.text + " — dismiss"}
            key={message.id}
            className="island"
            onClick={() => tell({ ...message, text: "" })}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 56 54"
              width="23"
              height="23"
              fill="#ffffff"
            >
              <path d="M5 4h12v18L31 7Q34 4 38 4h13L29 27H17v16q0 7-7 7H5Z" />
              <path d="M21 31h15l16 19H39q-4 0-7-4Z" fill="#62edbd" />
            </svg>
            <span className="full-alert">{message.text}</span>
            <span className="short-alert">
              {compactAlerts[message.text] ?? message.text}
            </span>
            <X size={15} />
          </button>
        )}
      </div>
      <aside className={open ? "open" : ""}>
        <img className="logo" src="/assets/logo-primary.svg" alt="KobaPair" />
        <div className="over">Workspace</div>
        <nav>
          {(Object.keys(pages) as Page[])
            .filter(
              (p) => (!publicDemo && (!remote || owner)) || p !== "Backups",
            )
            .map((p) => {
              const Icon = pages[p];
              return (
                <button
                  key={p}
                  aria-current={p === page ? "page" : undefined}
                  className={p === page ? "active" : ""}
                  onClick={() => go(p)}
                >
                  <Icon size={18} />
                  {p}
                  {p === "Review" && <small>{pending.length}</small>}
                </button>
              );
            })}
        </nav>
        <div className="bottom">
          {remote && <button onClick={remote.exit}>Business &amp; team</button>}
          {accounts && !remote && <a href="#account">Sign in</a>}
          <a href="#">
            <House size={18} />
            Home
          </a>
          <div className="user">
            <span className="avatar">{sample ? "AS" : "KP"}</span>
            <div>
              {name ?? (sample ? "Amara Studio" : "Local batch")}
              <small>
                {remote?.space.role ?? "Merchant"} ·{" "}
                {sample ? "Demo" : "Private"}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <div id="shade" onClick={() => toggle(false)} />
      <main>
        <header>
          <div className="actions">
            <button
              aria-expanded={open}
              aria-label="Open navigation"
              id="menu"
              onClick={() => {
                toggle(true);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLButtonElement>("nav button.active")
                    ?.focus(),
                );
              }}
            >
              <Menu size={18} />
            </button>
            <img
              className="mobile"
              src="/assets/logo-primary.svg"
              width="112"
              alt="KobaPair"
            />
            <span className="desktop">
              {name ?? (sample ? "Amara Studio" : "Local batch")}　 /
            </span>
            <strong className="desktop">{page}</strong>
          </div>
          <div className="actions">
            {!publicDemo && (!remote || owner) && (
              <ImportDialog
                remote={!!remote}
                prepare={(b, alias) => view(append(book, alias, b))}
                account={book?.account}
                start={(b, alias) => {
                  if (!book && raw.current)
                    throw Error(
                      "Unreadable saved data. Open Backups to recover first.",
                    );
                  save(append(book, alias, b));
                  notify("Batch saved on this device");
                  go("Overview");
                }}
              />
            )}
            {remote ? (
              <button onClick={remote.exit} aria-label="Business settings">
                <Wallet size={16} />
                <span className="desktop">Account</span>
              </button>
            ) : (
              <button
                aria-label={
                  sample ? (book ? "Resume saved" : "Reset demo") : "Try demo"
                }
                onClick={() => {
                  if (sample && book) {
                    setSample(false);
                  } else {
                    loadDemo(demo());
                    setSample(true);
                  }
                  go("Overview");
                }}
              >
                <RotateCcw size={16} />
                <span className="desktop">
                  {sample ? (book ? "Resume saved" : "Reset demo") : "Try demo"}
                </span>
              </button>
            )}
          </div>
        </header>
        <div className="wrap">
          {issue && <p role="alert">{issue}</p>}
          {!book && raw.current && (
            <p role="alert">
              Saved history is unreadable. Open Backups to recover.
            </p>
          )}
          {!sample && book && (
            <label className="picker">
              {book.account}
              <select
                aria-label="Active batch"
                value={book.active}
                onChange={(e) =>
                  attempt(() => {
                    if (remote)
                      update({ ...book, active: Number(e.target.value) });
                    else save({ ...book, active: Number(e.target.value) });
                    go(page);
                    notify("Batch switched");
                  })
                }
              >
                {book.batches.map((b, i) => (
                  <option key={i} value={i}>
                    Batch {i + 1} · {b.orders.length} orders
                  </option>
                ))}
              </select>
            </label>
          )}
          {page === "Reports" && (
            <Reports
              key={sample ? "demo" : "private"}
              book={sample ? null : book}
              batch={batch}
              notify={notify}
            />
          )}
          {!publicDemo && (!remote || owner) && page === "Backups" && (
            <div className="reports">
              <h1>Backups</h1>
              <div className="panel">
                <h2>
                  {book
                    ? book.account +
                      " · " +
                      book.batches.length +
                      " saved batches"
                    : "No saved batches"}
                </h2>
                <p>
                  {remote ? (
                    "Records are stored on your workspace server. Protect unencrypted JSON downloads."
                  ) : (
                    <>
                      Imported batches and decisions save automatically in this
                      browser. Demo changes are separate. Browser data and
                      downloaded JSON are unencrypted. Clearing site data
                      removes local history.
                    </>
                  )}
                </p>
                <div className="actions">
                  <button
                    disabled={!book && !raw.current}
                    onClick={() => {
                      saveFile(
                        "private.snapshot.json",
                        raw.current!,
                        "application/json",
                      );
                      notify("Private backup downloaded");
                    }}
                  >
                    Download backup
                  </button>
                  {!remote && (
                    <button
                      disabled={!raw.current}
                      onClick={() => {
                        if (
                          confirm(
                            "Remove all local batches and decisions? Keep a separate backup first.",
                          )
                        )
                          attempt(() => {
                            save(null);
                            loadDemo(demo());
                            notify("Local history cleared");
                          });
                      }}
                    >
                      Clear local data
                    </button>
                  )}
                </div>
              </div>
              <div className="panel">
                <h2>Restore from file</h2>
                <p>
                  Restore replaces all saved batches. Only restore a trusted
                  file. Older backups may be missing recent allocations.
                </p>
                <input
                  type="file"
                  aria-label="Restore backup"
                  accept=".json"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    try {
                      if (f.size > 16000000) throw Error();
                      const original = raw.current;
                      const next = restore(await f.text(), book?.account);
                      if (remote) checkBook(next);
                      if (raw.current !== original) throw Error();
                      if (
                        confirm(
                          (remote
                            ? "Fictional data only. This can erase newer approvals and dispatches. Replace shared business history with "
                            : "Replace local history with ") +
                            next.batches.length +
                            " batches for " +
                            next.account +
                            "?",
                        )
                      )
                        attempt(() => {
                          save(next);
                          notify("Backup restored");
                          go("Overview");
                        });
                    } catch (err) {
                      error(
                        err instanceof Error && err.message === betaError
                          ? betaError
                          : "Restore rejected. Check the account and backup format. Saved data is unchanged.",
                      );
                    }
                  }}
                />
              </div>
            </div>
          )}
          {remote && !book && !extra && (
            <section className="emptyBusiness">
              <Package size={34} />
              <h1>{name}</h1>
              <p>
                {owner
                  ? "Your workspace is empty. Choose New batch above to import orders and credits, or restore a trusted backup."
                  : "Your owner hasn’t imported orders yet."}
              </p>
              <a href="#workspace">Explore the guest demo ↗</a>
            </section>
          )}
          {!extra && (!remote || book) && (
            <>
              <div className="row intro">
                <div>
                  <h1>
                    {
                      {
                        Overview: "Payment overview",
                        Orders: "All orders",
                        Review: "Review queue",
                        Dispatch: "Dispatch",
                        Reports: "Reports",
                        Backups: "Backups",
                      }[page]
                    }
                  </h1>
                  <p>
                    {sample
                      ? "Demo batch 04 · Sample data only"
                      : "Checking " + book?.batches.length + " saved batches"}
                  </p>
                </div>
                {page === "Dispatch" ? (
                  <button
                    className="primary"
                    disabled={!ready.length}
                    onClick={() => {
                      if (
                        confirm(
                          "Export all " +
                            ready.length +
                            " ready IDs, regardless of filters?",
                        )
                      ) {
                        if (
                          !remote &&
                          !sample &&
                          localStorage.getItem(key) !== raw.current
                        ) {
                          error("History changed. Reload before exporting.");
                          return;
                        }
                        const exportList = () => {
                          download(batch);
                          notify("Packing list exported");
                        };
                        if (remote) remote.submit({ op: "ping" }, exportList);
                        else exportList();
                      }
                    }}
                  >
                    Export CSV
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={
                      page === "Review" ? !visible.length : !pending.length
                    }
                    onClick={() =>
                      page === "Review" ? inspect(visible[0]!.id) : go("Review")
                    }
                  >
                    {page === "Review" ? "Review next" : "Review"}
                    <ChevronRight size={16} />
                  </button>
                )}
              </div>
              <section className="cards">
                {(page === "Review"
                  ? [
                      {
                        title: "Pending orders",
                        value: pending.length,
                        note: total(pending) + " awaiting review",
                        Icon: Search,
                      },
                      {
                        title: "Shared claims",
                        value: conflicts.length,
                        note: "Orders in conflict",
                        Icon: ReceiptText,
                      },
                      {
                        title: "Candidates",
                        value: candidates.length,
                        note: "Require confirmation",
                        Icon: CircleCheck,
                      },
                    ]
                  : page === "Dispatch"
                    ? [
                        {
                          title: "Ready to pack",
                          value: ready.length,
                          note: total(ready) + " approved",
                          Icon: Package,
                        },
                        {
                          title: "Dispatched",
                          value: shipped.length,
                          note: total(shipped) + " handed over",
                          Icon: CircleCheck,
                        },
                        {
                          title: "On hold",
                          value: pending.length,
                          note: "Awaiting review",
                          Icon: Search,
                        },
                      ]
                    : [
                        {
                          title: "Order value",
                          value: total(rows),
                          note: rows.length + " orders in this batch",
                          Icon: Wallet,
                        },
                        {
                          title: "Approved",
                          value: total([...ready, ...shipped]),
                          note: ready.length + " ready for dispatch",
                          Icon: CircleCheck,
                        },
                        {
                          title: "Awaiting review",
                          value: pending.length,
                          note: total(pending) + " in orders",
                          Icon: Search,
                        },
                      ]
                ).map(({ title, value, note, Icon }) => (
                  <div className="card" key={title}>
                    <div className="row">
                      {title}
                      <span className="square">
                        <Icon size={18} />
                      </span>
                    </div>
                    <div className="value">{value}</div>
                    <small>{note}</small>
                  </div>
                ))}
              </section>
              <section className="panel">
                <div className="row paneltop">
                  <h2>
                    {page === "Dispatch" ? "Packing list" : "Order activity"}
                  </h2>
                  <label className="search">
                    <Search size={17} />
                    <input
                      type="search"
                      placeholder="Search orders"
                      aria-label="Search orders"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                </div>
                <div className="tabs">
                  {["All", ...new Set(base.map((r) => r.status))].map((t) => (
                    <button
                      key={t}
                      className={tab === t ? "on" : ""}
                      onClick={() => filter(t)}
                    >
                      {t}
                      <small>
                        {
                          base.filter((r) => t === "All" || r.status === t)
                            .length
                        }
                      </small>
                    </button>
                  ))}
                </div>
                <div className="record head">
                  <span>Customer / Order</span>
                  <span>Transfer ref.</span>
                  <span>Order amount</span>
                  <span>Status</span>
                </div>
                {visible.slice(0, limit).map((r) => (
                  <button
                    key={r.id}
                    className="record"
                    onClick={() => inspect(r.id)}
                  >
                    <span>
                      <strong>{r.name}</strong>
                      <small>{r.id}</small>
                    </span>
                    <span className="ref">{r.ref}</span>
                    <span className="amount">{money(r.due)}</span>
                    <span className={"badge " + r.status}>{r.status}</span>
                    <ChevronRight className="icon" />
                  </button>
                ))}
                {visible.length > limit && (
                  <button onClick={() => showMore(limit + 100)}>
                    Show more orders
                  </button>
                )}
                {!visible.length && (
                  <p className="empty">No orders in this view.</p>
                )}
                <div className="foot" aria-live="polite">
                  {Math.min(visible.length, limit)} of {base.length} orders ·{" "}
                  {remote
                    ? "Saved to workspace"
                    : sample
                      ? "Demo session"
                      : "Saved locally"}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
      <dialog ref={dialog} aria-labelledby="detail" onClose={() => select("")}>
        {selected && (
          <form
            key={id}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              attempt(() => {
                commit(
                  decide(
                    batch,
                    id,
                    selected.canApprove ? "approve" : "undo",
                    String(data.get("reason")),
                    data.has("verified"),
                  ),
                );
                notify(
                  selected.canApprove ? "Order approved" : "Approval undone",
                );
                filter("All");
                dialog.current?.close();
              });
            }}
          >
            <div className="row">
              <h2 id="detail">
                {id} · {selected.name}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => dialog.current?.close()}
              >
                ✕
              </button>
            </div>
            <b>{selected.status}</b>
            <div className="notice">
              Due {money(selected.due)} · {selected.ref} · Credit{" "}
              {selected.credit
                ? money(selected.credit.amount)
                : "No unique match"}
            </div>
            <p>
              {selected.prior
                ? "Already allocated to " +
                  selected.prior +
                  " in another batch. Hold this parcel."
                : selected.status === "Dispatched"
                  ? "Already handed over. This order is excluded from new packing lists."
                  : selected.status === "Conflict"
                    ? rows
                        .filter((r) => r.ref === selected.ref)
                        .map((r) => r.name)
                        .join(" and ") +
                      " claim one credit. Only one order can use it."
                    : selected.canApprove
                      ? "A matching reference alone does not prove ownership."
                      : selected.status === "Approved"
                        ? "Undo removes this ID from future packing lists. Replace existing copies."
                        : "Hold this parcel. The credit is unavailable or insufficient."}
            </p>
            {(!remote || owner) &&
              page === "Dispatch" &&
              selected.status === "Approved" && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    if (
                      confirm(
                        "Confirm handoff of " + id + "? This cannot be undone.",
                      )
                    ) {
                      attempt(() => {
                        commit({
                          ...batch,
                          shipped: [...(batch.shipped ?? []), id],
                        });
                        notify("Parcel dispatched");
                      });
                      filter("All");
                      dialog.current?.close();
                    }
                  }}
                >
                  Mark dispatched
                </button>
              )}
            {selected.canApprove && (
              <label>
                <input name="verified" type="checkbox" required /> I checked
                independent order and payment evidence.
              </label>
            )}
            {(selected.canApprove || selected.status === "Approved") && (
              <>
                <label>
                  Decision reason
                  <input
                    name="reason"
                    required
                    maxLength={500}
                    pattern=".*\S.*"
                    autoComplete="off"
                  />
                </label>
                <button className="primary">
                  {selected.canApprove ? "Approve order" : "Undo approval"}
                </button>
              </>
            )}
          </form>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  accounts ? <Accounts /> : <App />,
);
