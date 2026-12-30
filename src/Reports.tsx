import { useState } from "react";
import Papa from "papaparse";
import { review, type Batch } from "./domain/batch";
import { saveFile, type Book } from "./ledger";
export const cash = (n: number) =>
  "₦" +
  Math.floor(n / 100).toLocaleString("en-NG") +
  (n % 100 ? "." + String(n % 100).padStart(2, "0") : "");
const decimal = (n: number) =>
  String(Math.floor(n / 100)) + "." + String(n % 100).padStart(2, "0");
const paid = (r: { status: string }) =>
  ["Approved", "Dispatched"].includes(r.status);
export function report(batches: Batch[]) {
  const rows = batches.flatMap((b) => review(b));
  const credits = new Map(
    batches.flatMap((b) => b.credits.map((c) => [c.id, c] as const)),
  );
  const allocated = new Set(rows.filter(paid).map((r) => r.credit!.id));
  const unavailable = new Set(
    batches.length === 1 ? Array.from(batches[0]?.blocked?.keys() ?? []) : [],
  );
  const unused = [...credits.values()].filter(
    (c) => !allocated.has(c.id) && !c.reversed && !unavailable.has(c.id),
  );
  const sum = (list: typeof rows) => list.reduce((n, r) => n + r.due, 0);
  return {
    rows,
    unused,
    sum,
    approved: sum(rows.filter(paid)),
    open: sum(rows.filter((r) => !paid(r))),
    available: unused.reduce((n, c) => n + c.amount, 0),
  };
}
function allocations(book: Book) {
  const map = new Map<string, string>();
  for (const b of book.batches)
    for (const e of b.events) {
      if (e.action === "approve") map.set(e.credit, e.order);
      else if (map.get(e.credit) === e.order) map.delete(e.credit);
    }
  return map;
}
export function Reports({
  book,
  batch,
  notify,
}: {
  book: Book | null;
  batch: Batch;
  notify: (s: string) => void;
}) {
  const [limit, expand] = useState(100);
  const [all, scope] = useState(false);
  const owners = all && book ? allocations(book) : undefined;
  const batches =
    all && book
      ? book.batches.map((b) => ({ ...b, blocked: owners }))
      : [batch];
  const { rows, unused, sum, approved, open, available } = report(batches);
  const audit = batches.flatMap((b) =>
    b.events.map((e) => [
      e.at ?? "Demo",
      e.order,
      e.credit,
      e.action,
      e.reason,
    ]),
  );
  const csv = (name: string, data: string[][]) => {
    saveFile(
      name + ".csv",
      Papa.unparse(data, { escapeFormulae: /^[\s]*[=+@\-\t\r]/ }),
    );
    notify("Report exported");
  };
  return (
    <div className="reports">
      <div className="row">
        <h2>Reconciliation report</h2>
        {book && (
          <select
            aria-label="Report scope"
            value={all ? "all" : "current"}
            onChange={(e) => scope(e.target.value === "all")}
          >
            <option value="current">Current batch</option>
            <option value="all">All batches</option>
          </select>
        )}
      </div>
      <div className="cards">
        {[
          ["Approved orders", approved],
          ["Pending order value", open],
          ["Unused credits", available],
        ].map(([label, value]) => (
          <div key={label} className="card">
            {label}
            <div className="value">{cash(Number(value))}</div>
          </div>
        ))}
      </div>
      <div className="panel">
        <h2>Order breakdown</h2>
        <p>
          {rows.length} orders · {cash(sum(rows))} total ·{" "}
          {Math.round((100 * rows.filter(paid).length) / rows.length)}% approved
          by count
        </p>
        {[...new Set(rows.map((r) => r.status))].map((status) => {
          const group = rows.filter((r) => r.status === status);
          return (
            <div key={status} className="bar">
              <span>
                {status} ({group.length})
              </span>
              <progress
                aria-label={status}
                max={rows.length}
                value={group.length}
              />
              <b>{cash(sum(group))}</b>
            </div>
          );
        })}
        <p>
          Pending value includes the full price of unresolved orders. Unused
          credits exclude allocations in other saved batches.
        </p>
        <div className="actions">
          <button
            onClick={() =>
              csv("orders", [
                ["Order", "Reference", "Due NGN", "Status", "Credit ID"],
                ...rows.map((r) => [
                  r.id,
                  r.ref,
                  decimal(r.due),
                  r.status,
                  paid(r) ? r.credit!.id : "",
                ]),
              ])
            }
          >
            Export orders
          </button>
          <button
            onClick={() =>
              csv("unused", [
                ["Credit ID", "Reference", "NGN"],
                ...unused.map((c) => [c.id, c.ref, decimal(c.amount)]),
              ])
            }
          >
            Unused credits ({unused.length})
          </button>
          <button
            onClick={() =>
              csv("decisions", [
                ["Time UTC", "Order", "Credit", "Action", "Reason"],
                ...audit,
              ])
            }
          >
            Export decisions
          </button>
          <button onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>
      <div className="panel">
        <h2>Decision history</h2>
        {audit.length > limit && (
          <button onClick={() => expand(limit + 100)}>
            Show older decisions
          </button>
        )}
        {!audit.length && <p>No decisions yet.</p>}
        {audit
          .slice(-limit)
          .reverse()
          .map(([at, id, credit, action, reason], i) => (
            <details key={i}>
              <summary>
                {id} · {action} · {credit}
              </summary>
              <p>
                {at} — {reason}
              </p>
            </details>
          ))}
      </div>
    </div>
  );
}
