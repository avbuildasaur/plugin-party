import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function TipQr({ value }: { value: string }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(value, {
      margin: 1,
      width: 220,
      color: { dark: "#12211f", light: "#f4f1ea" },
    }).then((url) => {
      if (live) setSrc(url);
    });
    return () => {
      live = false;
    };
  }, [value]);

  if (!src) return <div className="h-[220px] w-[220px] border-2 border-line bg-bg" />;
  return <img src={src} alt="" width={220} height={220} className="border-2 border-line" />;
}

export function PayCode({ href, display }: { href: string; display: string }) {
  return (
    <div>
      <div className="flex justify-center">
        <TipQr value={href} />
      </div>
      <p className="mt-3 break-all text-sm font-semibold">{display}</p>
      {href !== display ? <p className="mt-1 break-all text-sm text-muted">{href}</p> : null}
    </div>
  );
}
