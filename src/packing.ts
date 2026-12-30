import { review, type Batch } from "./domain/batch";
export function packing(b: Batch) {
  const ids = review(b)
    .filter((r) => r.status === "Approved")
    .map((r) => r.id);
  if (
    !ids.length ||
    ids.some((id) => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(id))
  )
    throw Error("No safe export");
  return ["Order ID", ...ids].join("\r\n");
}
export function download(b: Batch) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([packing(b)], { type: "text/csv" }));
  a.download = "KobaPair-packing.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
