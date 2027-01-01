import { checkBook } from "./beta";
import { useState, useRef } from "react";
import { headers, readBatch } from "./import";
import { review, type Batch } from "./domain/batch";
export function ImportDialog({
  remote,
  prepare,
  start,
  account,
}: {
  remote?: boolean;
  prepare: (b: Batch, alias: string) => Batch;
  account?: string;
  start: (b: Batch, alias: string) => void;
}) {
  const [confirmed, confirmSample] = useState(false);
  const [alias, rename] = useState("My shop");
  const revision = useRef([0, 0]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState(["", ""]),
    [error, fail] = useState(""),
    [preview, show] = useState<Batch>();
  function edit(i: number, text: string) {
    revision.current[i] = (revision.current[i] ?? 0) + 1;
    confirmSample(false);
    show(undefined);
    fail("");
    setData((old) => old.map((v, n) => (n === i ? text : v)));
  }
  return (
    <>
      <button
        aria-label="New batch"
        onClick={() => dialog.current?.showModal()}
      >
        New batch
      </button>
      <dialog
        ref={dialog}
        aria-label="New batch"
        onClose={() => {
          revision.current = revision.current.map((n) => n + 1);
          setData(["", ""]);
          confirmSample(false);
          rename("My shop");
          show(undefined);
          fail("");
        }}
      >
        <div className="row">
          <h2>New batch</h2>
          <button
            aria-label="Close import"
            onClick={() => dialog.current?.close()}
          >
            ✕
          </button>
        </div>
        <p>
          {remote && (
            <strong>
              Fictional records only. Do not import real customer or bank
              data.{" "}
            </strong>
          )}
          Use one NGN account and stable bank credit IDs. Only include settled
          positive credits. No automatic reversal checks.
        </p>
        <label>
          Account alias
          <input
            disabled={!!account}
            value={account ?? alias}
            maxLength={60}
            onChange={(e) => {
              show(undefined);
              confirmSample(false);
              rename(e.target.value);
            }}
          />
        </label>
        <button
          onClick={() => {
            edit(
              0,
              headers[0] +
                "\nA01,Ada,R17,25000\nA02,Tobi,R17,25000\nA03,Efe,R18,15000",
            );
            edit(1, headers[1] + "\nC01,R17,25000\nC02,R18,15000");
          }}
        >
          Fill example
        </button>
        {["Orders", "Credits"].map((label, i) => (
          <section key={label}>
            <h3>{label}</h3>
            <small>Type or paste CSV with this header, or choose a file.</small>
            <code style={{ display: "block", overflowWrap: "anywhere" }}>
              {headers[i]}
            </code>
            <textarea
              rows={3}
              aria-label={label + " CSV"}
              value={data[i]}
              onChange={(e) => edit(i, e.target.value)}
            />
            <input
              style={{ width: "100%" }}
              aria-label={label + " file"}
              type="file"
              accept=".csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) {
                  edit(i, "");
                  try {
                    if (f.size > 2000000) throw Error();
                    const token = revision.current[i];
                    const data = await f.text();
                    if (token === revision.current[i]) edit(i, data);
                  } catch {
                    fail("Choose a readable CSV under 2 MB.");
                  }
                }
              }}
            />
          </section>
        ))}
        {error && <p role="alert">{error}</p>}
        {preview ? (
          <>
            <div className="notice">
              {preview.orders.length} orders · {preview.credits.length} credits
              · {review(preview).filter((r) => r.status === "Candidate").length}{" "}
              suggested matches ·{" "}
              {review(preview).filter((r) => r.status === "Reused").length}{" "}
              previously allocated
              <p>
                {remote
                  ? "Saving sends these records to your business workspace. Use a trusted device."
                  : "Saved unencrypted in this browser. Use a private device."}
                Previous batches are retained.
              </p>
            </div>
            {remote && (
              <label className="betaAgree">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirmSample(e.target.checked)}
                />
                I confirm these are fictional records.
              </label>
            )}
            <button
              disabled={remote && !confirmed}
              className="primary"
              onClick={() => {
                try {
                  const clean = { ...preview };
                  delete clean.blocked;
                  start(clean, account ?? alias.trim());
                } catch (e) {
                  fail((e as Error).message);
                  return;
                }
                dialog.current?.close();
              }}
            >
              Save batch
            </button>
          </>
        ) : (
          <button
            className="primary"
            onClick={() => {
              try {
                const parsed = readBatch(data[0]!, data[1]!);
                if (remote)
                  checkBook({
                    version: 1,
                    account: account ?? alias.trim(),
                    active: 0,
                    batches: [parsed],
                  });
                show(prepare(parsed, account ?? alias.trim()));
              } catch (e) {
                fail((e as Error).message);
              }
            }}
          >
            Preview batch
          </button>
        )}
      </dialog>
    </>
  );
}
