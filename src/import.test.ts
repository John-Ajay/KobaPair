import { test, expect } from "vitest";
import { headers, readBatch } from "./import";
import { decide, review } from "./domain/batch";
import { packing } from "./packing";
const orders = headers[0] + '\n001,"Ada, B",R1,10.05',
  credits = headers[1] + "\nC1,R1,10.05";
test("quoted CSV, exact kobo, leading zeros and handoff exclusion", () => {
  const batch = readBatch(orders, credits);
  expect(batch.orders[0]).toEqual({
    id: "001",
    name: "Ada, B",
    ref: "R1",
    due: 1005,
  });
  const approved = decide(batch, "001", "approve", "checked", true);
  expect(packing(approved)).toBe("Order ID\r\n001");
  const sent = { ...approved, shipped: ["001"] };
  expect(review(sent)[0]?.status).toBe("Dispatched");
  expect(() => packing(sent)).toThrow();
  expect(() => decide(sent, "001", "undo", "test", true)).toThrow();
});
test("reject duplicate identifiers, malformed amounts and unsafe IDs", () => {
  for (const text of [
    orders + "\n001,Sam,T,30",
    orders.replace("001", "=1"),
    orders + "9",
  ])
    expect(() => readBatch(text, credits)).toThrow();
});
test("import bounds, unsupported controls and broken header columns", () => {
  for (const text of [
    "x".repeat(2000001),
    orders.replace("001", "+2"),
    orders.replace("Ada", "A\u202eda"),
    orders.replace("order_id,customer", '"order_id,customer"'),
  ])
    expect(() => readBatch(text, credits)).toThrow();
});
