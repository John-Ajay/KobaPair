import { review, type Batch, type Credit } from "./domain/batch.ts";
export type Book = {
  version: 1;
  account: string;
  active: number;
  batches: Batch[];
};
export const key = "kobapair.book.v1";
const unsafe = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
const check = (ok: unknown) => {
  if (!ok) throw Error("Invalid backup or inconsistent allocation.");
};
const valid = (id: string) =>
  typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(id);
function fields(row: object, allowed: string[]) {
  check(Object.keys(row).every((k) => allowed.includes(k)));
}
export function validate(book: Book) {
  fields(book, ["version", "account", "active", "batches"]);
  check(
    book.version === 1 &&
      !unsafe.test(book.account) &&
      typeof book.account === "string" &&
      book.account.trim() === book.account &&
      book.account.length > 0 &&
      book.account.length <= 60 &&
      Array.isArray(book.batches) &&
      Number.isInteger(book.active) &&
      book.batches[book.active],
  );
  const ids = new Set<string>(),
    credits = new Map<string, Credit>(),
    used = new Set<string>();
  let amount = 0,
    due = 0;
  for (const b of book.batches) {
    fields(b, ["orders", "credits", "events", "shipped"]);
    check(
      Array.isArray(b.orders) &&
        b.orders.length &&
        Array.isArray(b.credits) &&
        b.credits.length &&
        Array.isArray(b.events) &&
        !("blocked" in b),
    );
    const orders = new Map(b.orders.map((o) => [o.id, o]));
    const local = new Map(b.credits.map((c) => [c.id, c]));
    const refs = new Map<string, number>();
    for (const o of b.orders) {
      fields(o, ["id", "name", "ref", "due"]);
      check(
        valid(o.id) &&
          typeof o.name === "string" &&
          !unsafe.test(o.name) &&
          typeof o.ref === "string" &&
          !unsafe.test(o.ref) &&
          o.ref === o.ref.trim() &&
          Number.isSafeInteger((due += o.due)),
      );
      if (ids.has(o.id))
        throw Error(
          "Order " +
            o.id +
            " already exists. Use distinct order IDs across batches.",
        );
      ids.add(o.id);
    }
    for (const c of b.credits) {
      fields(c, ["id", "ref", "amount", "reversed"]);
      check(
        valid(c.id) &&
          typeof c.ref === "string" &&
          !unsafe.test(c.ref) &&
          c.ref === c.ref.trim() &&
          (c.reversed === undefined || typeof c.reversed === "boolean"),
      );
      const old = credits.get(c.id);
      if (
        old &&
        (old.amount !== c.amount ||
          old.ref !== c.ref ||
          !!old.reversed !== !!c.reversed)
      )
        throw Error(
          "Credit " +
            c.id +
            " differs from saved history. Check the source file.",
        );
      if (!old) check(Number.isSafeInteger((amount += c.amount)));
      credits.set(c.id, c);
      refs.set(c.ref, (refs.get(c.ref) ?? 0) + 1);
    }
    const assigned = new Map<string, string>();
    for (const e of b.events) {
      fields(e, ["at", "action", "credit", "reason", "order"]);
      const o = orders.get(e.order),
        c = local.get(e.credit);
      check(
        o &&
          c &&
          !c.reversed &&
          o.ref &&
          o.ref === c.ref &&
          refs.get(c.ref) === 1 &&
          o.due === c.amount &&
          typeof e.reason === "string" &&
          e.reason.trim() &&
          (!("at" in e) ||
            (typeof e.at === "string" &&
              new Date(e.at).toISOString() === e.at)),
      );
      if (e.action === "approve") {
        check(!assigned.has(e.credit));
        assigned.set(e.credit, e.order);
      } else {
        check(e.action === "undo" && assigned.get(e.credit) === e.order);
        assigned.delete(e.credit);
      }
    }
    for (const id of assigned.keys()) {
      check(!used.has(id));
      used.add(id);
    }
    const approved = new Set(assigned.values());
    if (b.shipped !== undefined)
      check(
        Array.isArray(b.shipped) &&
          new Set(b.shipped).size === b.shipped.length &&
          b.shipped.every((id) => approved.has(id)),
      );
    review(b);
  }
  return book;
}
export function view(book: Book, index = book.active): Batch {
  const blocked = new Map<string, string>();
  book.batches.forEach((b, i) => {
    if (i !== index)
      for (const e of b.events) {
        fields(e, ["at", "action", "credit", "reason", "order"]);
        if (e.action === "approve") blocked.set(e.credit, e.order);
        else if (blocked.get(e.credit) === e.order) blocked.delete(e.credit);
      }
  });
  return { ...book.batches[index]!, blocked };
}
export function append(book: Book | null, account: string, b: Batch): Book {
  if (book && account !== book.account)
    throw Error("Account alias does not match.");
  return validate({
    version: 1,
    account,
    active: book?.batches.length ?? 0,
    batches: [...(book?.batches ?? []), b],
  });
}
export function restore(raw: string, account?: string) {
  if (raw.length > 4000000) throw Error("Backup exceeds local storage limit.");
  const book = validate(JSON.parse(raw));
  if (account && book.account !== account)
    throw Error("Backup belongs to a different account.");
  return book;
}
export function saveFile(name: string, value: string, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([value], { type }));
  a.download = "KobaPair-" + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
