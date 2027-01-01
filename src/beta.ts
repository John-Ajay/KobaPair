export const betaVersion = "2027-01-01.1";
export const betaError =
  "Use fictional data only. Remove email addresses, phone or account numbers, and payment credentials.";
// A guardrail for common accidental disclosures, not a classifier of real people.
export function checkSample(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const s = value.normalize("NFKC").replace(/[\u200b-\u200f\ufeff]/g, "");
    if (
      /[^\s@]@[^\s@]|(?:\d[ .()+-]*){10}|\b(?:password|passcode|cvv|cvc|otp|pin)\s*[:=]\s*\S/i.test(
        s,
      )
    )
      throw Error(betaError);
  }
}
export function checkBook(value: import("./ledger").Book) {
  checkSample(value.account);
  for (const b of value.batches) {
    for (const o of b.orders) checkSample(o.id, o.name, o.ref);
    for (const c of b.credits) checkSample(c.id, c.ref);
    for (const e of b.events) checkSample(e.reason);
  }
}
