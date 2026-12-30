import { test, expect } from "vitest";
import { demo } from "../demo";
import { review, decide } from "./batch";
import { packing } from "../packing";
test("shared references remain conflicts regardless of order", () => {
  const b = demo();
  for (const orders of [b.orders, [...b.orders].reverse()])
    expect(
      review({ ...b, orders }).filter((r) => r.status === "Conflict"),
    ).toHaveLength(2);
});
test("no unsupported approval, duplicate release or unsafe undo", () => {
  const b = demo(),
    id = "KP-1048";
  expect(() => decide(b, id, "approve", "note", false)).toThrow();
  expect(() => decide(b, id, "approve", " ", true)).toThrow();
  const next = decide(b, id, "approve", "checked", true);
  for (const key of [id, "KP-1047"])
    expect(() => decide(next, key, "approve", "checked", true)).toThrow();
  expect(packing(next)).toContain(id);
  expect(packing(decide(next, id, "undo", "error", false))).toBe(packing(b));
  expect(packing(b)).toBe("Order ID\r\nKP-1044\r\nKP-1043\r\nKP-1041");
});
test("invalid amounts, duplicate IDs and partial credits fail closed", () => {
  const b = demo();
  expect(() => review({ ...b, orders: [...b.orders, b.orders[0]!] })).toThrow();
  expect(() =>
    review({ ...b, credits: b.credits.map((c) => ({ ...c, amount: 0.1 })) }),
  ).toThrow();
  expect(() => decide(b, "KP-1045", "approve", "note", true)).toThrow();
});
test("reversal or ambiguous bank record blocks release", () => {
  const b = demo(),
    c = b.credits.find((c) => c.ref === "TX20")!;
  for (const credits of [
    [...b.credits, { ...c, id: "other" }],
    b.credits.map((x) => (x === c ? { ...c, reversed: true } : x)),
  ])
    expect(packing({ ...b, credits })).not.toContain("KP-1044");
});
