import { type Batch, decide } from "./domain/batch";
export function demo() {
  const rows: [string, string, number][] = [
    ["Amaka Okafor", "TX17", 25000],
    ["David Musa", "TX17", 25000],
    ["Esther Obi", "TX18", 48000],
    ["Samuel Eze", "TX19", 25000],
    ["Zainab Ali", "TX20", 62000],
    ["Tobi Aina", "TX21", 32500],
    ["Ada Nwosu", "TX22", 15000],
    ["Ife Ade", "TX23", 44000],
  ];
  const orders = rows.map(([name, ref, n], i) => ({
    name,
    ref,
    due: n * 100,
    id: "KP-" + (1048 - i),
  }));
  const credits = orders.slice(1).map((o) => ({
    ref: o.ref,
    id: "bank-" + o.ref,
    amount: o.ref === "TX19" ? 1500000 : o.due,
  }));
  let batch: Batch = { orders, credits, events: [] };
  for (const id of ["KP-1044", "KP-1043", "KP-1041"])
    batch = decide(batch, id, "approve", "Sample decision", true);
  return batch;
}
