export type Order = { id: string; name: string; ref: string; due: number };
export type Credit = {
  id: string;
  ref: string;
  amount: number;
  reversed?: boolean;
};
type Decision = {
  order: string;
  credit: string;
  reason: string;
  at?: string;
  action: "approve" | "undo";
};
export type Batch = {
  orders: readonly Order[];
  credits: readonly Credit[];
  events: readonly Decision[];
  blocked?: Map<string, string>;
  shipped?: readonly string[];
};

function unique(rows: readonly { id: string }[]) {
  if (
    rows.some((r) => !r.id.trim()) ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw Error("Invalid or duplicate ID");
}
export function review(b: Batch) {
  unique(b.orders);
  unique(b.credits);
  const claimed = new Map<string, number>(),
    credits = new Map<string, Credit[]>();
  let total = 0;
  for (const o of b.orders) {
    if (
      !Number.isSafeInteger(o.due) ||
      o.due <= 0 ||
      !Number.isSafeInteger((total += o.due))
    )
      throw Error("Invalid order amount");
    claimed.set(o.ref, (claimed.get(o.ref) ?? 0) + 1);
  }
  for (const c of b.credits) {
    if (!Number.isSafeInteger(c.amount) || c.amount <= 0)
      throw Error("Expected positive credits");
    const group = credits.get(c.ref) ?? [];
    group.push(c);
    credits.set(c.ref, group);
  }
  const used = new Map<string, string>();
  for (const e of b.events) {
    if (e.action === "approve") used.set(e.credit, e.order);
    else used.delete(e.credit);
  }
  const sent = new Set(b.shipped);
  return b.orders.map((o) => {
    const matches = credits.get(o.ref) ?? [];
    const credit =
      matches.length === 1 && o.ref.trim() ? matches[0] : undefined;
    const owner = credit && used.get(credit.id);
    const other = credit && b.blocked?.get(credit.id);
    const prior = owner === other ? undefined : other;
    const status = prior
      ? "Reused"
      : !credit || credit.reversed
        ? "Hold"
        : owner
          ? owner === o.id
            ? sent.has(o.id)
              ? "Dispatched"
              : "Approved"
            : "Unpaid"
          : (claimed.get(o.ref) ?? 0) > 1
            ? "Conflict"
            : credit.amount < o.due
              ? "Short"
              : credit.amount > o.due
                ? "Excess"
                : "Candidate";
    return {
      ...o,
      prior,
      credit,
      status,
      canApprove:
        !!credit &&
        !prior &&
        !credit.reversed &&
        !owner &&
        credit.amount === o.due,
    };
  });
}
export function decide(
  b: Batch,
  id: string,
  action: Decision["action"],
  reason: string,
  checked: boolean,
): Batch {
  const row = review(b).find((o) => o.id === id);
  if (
    !row?.credit ||
    !reason.trim() ||
    (action === "approve"
      ? !checked || !row.canApprove
      : row.status !== "Approved")
  )
    throw Error("Decision blocked");
  return {
    ...b,
    events: [
      ...b.events,
      {
        action,
        at: new Date().toISOString(),
        reason: reason.trim(),
        order: id,
        credit: row.credit.id,
      },
    ],
  };
}
