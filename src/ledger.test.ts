import { expect, test } from "vitest";
import { append, restore, view } from "./ledger";
import { decide, review } from "./domain/batch";
import { readBatch, headers } from "./import";
import { report } from "./Reports";
const make = (id: string) =>
  readBatch(
    headers[0] + "\n" + id + ",Ada,R,25000",
    headers[1] + "\nC,R,25000",
  );
const a = decide(make("A"), "A", "approve", "confirmed", true);
const pair = append(append(null, "shop", a), "shop", make("B"));
test("replay preserves allocation and blocks reuse in either direction", () => {
  const b = restore(JSON.stringify(pair), "shop");
  expect(review(view(b))[0]?.status).toBe("Reused");
  expect(() => decide(view(b), "B", "approve", "confirmed", true)).toThrow();
  expect(report([view(b, 0), view(b, 1)])).toMatchObject({
    approved: 2500000,
    open: 2500000,
    available: 0,
  });
  const undo = decide(a, "A", "undo", "correction", false);
  const reverse = {
    ...b,
    batches: [undo, decide(make("B"), "B", "approve", "checked", true)],
  };
  expect(review(view(restore(JSON.stringify(reverse)), 0))[0]?.status).toBe(
    "Reused",
  );
});
test("bad histories cannot replace the workspace", () => {
  for (const x of [
    { ...pair, version: 2 },
    {
      ...pair,
      batches: [a, decide(make("B"), "B", "approve", "checked", true)],
    },
    { ...pair, batches: [{ ...a, shipped: ["unknown"] }] },
    { ...pair, batches: [{ ...a, events: [{ ...a.events[0], credit: "?" }] }] },
  ])
    expect(() => restore(JSON.stringify(x))).toThrow();
  expect(() => restore(JSON.stringify(pair), "other")).toThrow();
  expect(() => append(pair, "shop", make("B"))).toThrow();
  expect(() =>
    append(pair, "shop", {
      ...make("D"),
      credits: [{ id: "C", amount: 1, ref: "R" }],
    }),
  ).toThrow();
});
test("10,000 unique records reconcile without dropped orders", () => {
  const b = {
    orders: Array.from({ length: 10000 }, (_, i) => ({
      id: "A" + i,
      name: "demo",
      ref: "R" + i,
      due: 100,
    })),
    credits: Array.from({ length: 10000 }, (_, i) => ({
      id: "C" + i,
      ref: "R" + i,
      amount: 100,
    })),
    events: [],
  };
  expect(
    review(view(append(null, "shop", b))).filter(
      (r) => r.status === "Candidate",
    ),
  ).toHaveLength(10000);
});
test("refuse oversized backup and invalid decision time", () => {
  expect(() => restore(" ".repeat(4000001))).toThrow();
  expect(() =>
    restore(
      JSON.stringify({
        ...pair,
        batches: [{ ...a, events: [{ ...a.events[0], at: "invalid" }] }],
      }),
    ),
  ).toThrow();
});
