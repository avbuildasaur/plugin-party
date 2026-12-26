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
