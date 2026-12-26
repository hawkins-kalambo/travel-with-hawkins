"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import styles from "@/app/components/services/services.module.css";

/** The ambassador's own luggage tag: their code, and a square people can scan. */
export default function CodeTag({ code, name, university, link }: { code: string; name: string; university: string; link: string }) {
  const [square, setSquare] = useState<{ link: string; url: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(link, { margin: 0, width: 420, errorCorrectionLevel: "M", color: { dark: "#0D2655", light: "#FFFFFF" } }).then((url) => { if (!cancelled) setSquare({ link, url }); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [link]);
  const size = code.length > 12 ? "text-[25px] sm:text-[28px]" : code.length > 8 ? "text-[30px] sm:text-[36px]" : "text-[42px] sm:text-[48px]";
  return (
    <figure aria-label={`Your ambassador tag, code ${code}`} className={`${styles.bagTag} mx-auto w-full max-w-[400px]`}>
      <svg className={styles.strap} viewBox="0 0 120 74" aria-hidden="true">
        <path d="M60 66C16 40 22 6 60 6S104 40 60 66" fill="none" stroke="#f56600" strokeWidth="9" strokeLinecap="round" />
      </svg>
      <div className={styles.bagPaper}>
        <span aria-hidden="true" className={styles.eyelet} />
        <div className="px-6 pt-12 text-center">
          <p className="text-[15px] font-bold leading-none text-orange-text">Book with my code</p>
          <p className={`mt-2.5 font-extrabold leading-none tracking-[-0.03em] text-navy [overflow-wrap:anywhere] ${size}`}>{code}</p>
        </div>
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)_116px] items-center gap-4 border-t-2 border-dashed border-[#c2cedf] px-6 pb-6 pt-5">
          <div className="min-w-0">
            <p className="text-lg font-extrabold leading-tight [overflow-wrap:anywhere]">{name}</p>
            {university && <p className="mt-1 text-[15px] leading-snug text-slate-text">{university}</p>}
            <p className="mt-2 text-[15px] leading-snug text-[#27394d]">Scan the square to book a bus seat.</p>
          </div>
          {square?.link === link ? (
            // eslint-disable-next-line @next/next/no-img-element -- drawn on this phone
            <img src={square.url} width={116} height={116} alt="Square code that opens your booking link" className="h-[116px] w-[116px]" />
          ) : (
            <span className="h-[116px] w-[116px] rounded bg-[#eef3fa]" />
          )}
        </div>
      </div>
    </figure>
  );
}
