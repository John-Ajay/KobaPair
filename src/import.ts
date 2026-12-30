import Papa from "papaparse";
import { review, type Batch } from "./domain/batch";
export const headers = [
  "order_id,customer,reference,amount",
  "credit_id,reference,amount",
];
function parse(text: string, index: number) {
  const source = index ? "Credits" : "Orders";
  if (text.length > 2000000)
    throw Error(source + ": maximum 2 million characters.");
  const parsed = Papa.parse<string[]>(text.trim(), {
    delimiter: ",",
    skipEmptyLines: "greedy",
  });
  const [header, ...rows] = parsed.data;
  if (
    parsed.errors.length ||
    header?.length !== (index ? 3 : 4) ||
    header?.map((x) => x.trim().toLowerCase()).join(",") !== headers[index] ||
    !rows.length
  )
    throw Error(
      source +
        ": enter the header shown and at least one data row. Check commas and quotation marks.",
    );
  const seen = new Set<string>();
  return rows.map((raw, i) => {
    const fields = raw.map((x) => x.trim());
    const id = fields[0]!,
      amount = fields.at(-1)!,
      ref = fields.at(-2)!;
    const error = source + ", row " + (i + 2) + ": ";
    if (
      fields.some((f) =>
        /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/.test(f),
      )
    )
      throw Error(error + "invalid control character.");
    if (fields.length !== (index ? 3 : 4))
      throw Error(error + "incorrect column count.");
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(id) || seen.has(id))
      throw Error(
        error +
          "use a unique ID starting with a letter or digit. Only letters, digits, _, . and - are allowed.",
      );
    seen.add(id);
    if (!/^\d+(\.\d{1,2})?$/.test(amount))
      throw Error(
        error + "enter positive naira without separators, e.g. 25000.50.",
      );
    const [whole, part = ""] = amount.split(".");
    const kobo = Number(whole + part.padEnd(2, "0"));
    if (!Number.isSafeInteger(kobo) || kobo <= 0)
      throw Error(error + "invalid amount.");
    return { id, ref, kobo, name: fields[1] || id };
  });
}
export function readBatch(orders: string, credits: string): Batch {
  const b = {
    orders: parse(orders, 0).map(({ id, name, ref, kobo }) => ({
      id,
      name,
      ref,
      due: kobo,
    })),
    credits: parse(credits, 1).map(({ id, ref, kobo }) => ({
      id,
      ref,
      amount: kobo,
    })),
    events: [],
  };
  review(b);
  return b;
}
