import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { PayCode } from "@/components/tip-qr";
import { payTargets } from "@/lib/payouts";
import { rememberReturn } from "@/lib/return-to";
import { useParty } from "@/lib/store";

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

export function TipButton({ userId }: { userId: string }) {
  const id = partyUserId(userId);
  const person = useParty((state) => state.users.find((user) => user.id === id));
  const meId = useParty((state) => state.currentUserId);
  const [open, setOpen] = useState(false);
  const { preferred, others } = payTargets(person);
  const name = person?.name || "this producer";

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
          <div className="relative max-h-[85vh] w-full max-w-md overflow-y-auto border-2 border-line bg-surface p-5">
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
            {preferred ? (
              <div className="mt-4">
                <p className="text-sm leading-relaxed text-muted">
                  {name} prefers <span className="font-semibold text-fg">{preferred.name}</span>. {preferred.note}
                </p>
                <div className="mt-4">
                  <PayCode href={preferred.href} display={preferred.display} />
                </div>
                {others.length ? (
                  <div className="mt-5 border-t-2 border-line pt-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Also accepts</p>
                    <ul className="mt-2 space-y-2">
                      {others.map((item) => (
                        <li key={item.id} className="text-sm leading-relaxed">
                          <span className="font-semibold">{item.name}</span>
                          <span className="mt-0.5 block break-all text-muted">{item.display}</span>
                          {item.id === "bitcoin" ? <span className="mt-0.5 block text-muted">{item.note}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                This creator has not enabled tipping. Tipping can be enabled through the{" "}
                {meId && meId !== "guest" ? (
                  <Link
                    to="/profile/$userId"
                    params={{ userId: meId }}
                    onClick={() => setOpen(false)}
                    className="font-semibold text-fg underline decoration-lime underline-offset-2"
                  >
                    My profile
                  </Link>
                ) : (
                  <Link
                    to="/sign-in"
                    onClick={() => {
                      setOpen(false);
                      rememberReturn();
                    }}
                    className="font-semibold text-fg underline decoration-lime underline-offset-2"
                  >
                    My profile
                  </Link>
                )}{" "}
                page.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}