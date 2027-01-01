import { expect, test } from "vitest";
import { checkSample, checkBook } from "./beta";
import { readBatch } from "./import";
import { append, restore } from "./ledger";
test("block common accidental identifiers and secrets", () => {
  for (const s of [
    "test@example.org",
    "1234 567 890",
    "０１２３４５６７８９",
    "12345\u200b67890",
    "PIN: 1234",
    "cvv=999",
    "password:abc",
    "OTP: 0123",
  ])
    expect(() => checkSample(s)).toThrow(/fictional/);
  expect(() =>
    checkSample("TX17", "KP-1048", "Ada", "Sample order 25"),
  ).not.toThrow();
});
test("validate restored records before remote save", () => {
  const b = append(
    null,
    "Studio",
    readBatch(
      "order_id,customer,reference,amount\nA1,Ada,R17,25000",
      "credit_id,reference,amount\nC1,R17,25000",
    ),
  );
  checkBook(b);
  const bad = restore(JSON.stringify(b).replace("Ada", "test@example.org"));
  expect(() => checkBook(bad)).toThrow(/fictional/);
  expect(() => checkBook({ ...b, account: "0800 123 4567" })).toThrow(
    /fictional/,
  );
});
