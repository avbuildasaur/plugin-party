import { useState } from "react";
import { TipQr } from "@/components/tip-qr";
import { useParty } from "@/lib/store";

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

export function TipButton({ userId }: { userId: string }) {
  const id = partyUserId(userId);
  const person = useParty((state) => state.users.find((user) => user.id === id));
  const [open, setOpen] = useState(false);
  const enabled = Boolean(person?.tippingEnabled && person.tipAddress);
  const address = person?.tipAddress ?? "";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press inline-flex h-10 items-center border-2 border-line bg-bg px-2.5 text-sm font-bold text-fg"
      >
        Tip
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4" role="dialog" aria-labelledby="tip-title">
          <div className="relative w-full max-w-md border-2 border-line bg-surface p-5">
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center border-2 border-line text-lg font-bold leading-none"
            >
              ×
            </button>
            <h2 id="tip-title" className="pr-10 font-display text-3xl font-bold">
              Tip
            </h2>
            {enabled ? (
              <div className="mt-4">
                <p className="text-sm leading-relaxed text-muted">
                  Scan this with a bitcoin wallet, or copy the address. The payment goes straight to {person?.name || "this producer"}.
                </p>
                <div className="mt-4 flex justify-center">
                  <TipQr value={address} />
                </div>
                <p className="mt-3 break-all text-sm font-semibold">{address}</p>
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                This creator has not enabled tipping. Tipping can be enabled through the "my profile" page.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
