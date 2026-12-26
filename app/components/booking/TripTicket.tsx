import type { ReactNode } from "react";
import { MiniCoach } from "../home/Coach";
import OperatorStars from "../OperatorStars";
import { universityCode } from "@/lib/journeyScene";
import { placeLabel } from "@/lib/placeSearch";
import styles from "./booking.module.css";

export const shortPlace = (place: string) => universityCode(place) ?? placeLabel(place);

export type TicketOperator = { name: string; logoUrl?: string | null; rating?: { average: number; count: number } | null };

export function OperatorBadge({ operator, size = 40 }: { operator: TicketOperator; size?: number }) {
  const initials = operator.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
  return operator.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
    <img src={operator.logoUrl} alt="" width={size} height={size} style={{ width: size, height: size }} className="flex-none rounded-xl border border-border-light bg-white object-contain p-1" />
  ) : (
    <span aria-hidden="true" style={{ width: size, height: size }} className="grid flex-none place-items-center rounded-xl bg-[#e4ecf7] text-[13px] font-extrabold text-navy">{initials}</span>
  );
}

/** From, to and the times, with the coach on the road between them. */
export function TripLine({ from, to, departs, arrives, note, large = false }: { from: string; to: string; departs: string | null; arrives?: string | null; note?: string | null; large?: boolean }) {
  return (
    <div>
      <div className={`flex items-center gap-3 font-extrabold leading-none tracking-[-0.03em] text-navy ${large ? "text-[34px]" : "text-[26px]"}`}>
        <span>{departs ?? shortPlace(from)}</span>
        <span aria-hidden="true" className="relative h-5 min-w-8 flex-1 border-b-2 border-orange">
          <span className="absolute bottom-0 left-1/2 -translate-x-1/2 leading-none">
            <MiniCoach width={46} height={16} />
          </span>
        </span>
        <span>{departs ? arrives ?? "" : shortPlace(to)}</span>
      </div>
      <div className="mt-1.5 flex justify-between gap-3 text-sm font-semibold leading-snug">
        {departs ? (
          <>
            <span>{shortPlace(from)}</span>
            {note && <span className="font-normal text-slate-text">{note}</span>}
            <span className="text-right">{shortPlace(to)}</span>
          </>
        ) : (
          note && <span className="font-normal text-slate-text">{note}</span>
        )}
      </div>
    </div>
  );
}

/** A label and its value on the ticket. Empty values show what is still to come. */
export function TicketField({ label, value, empty = "", wide = false }: { label: string; value: string | null | undefined; empty?: string; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-xs leading-snug text-slate-text">{label}</dt>
      <dd key={value || "empty"} className={`mt-0.5 break-words text-[15px] font-bold leading-snug ${value ? `text-navy-midnight ${styles.fill}` : "text-[#8a98ad]"}`}>
        {value || empty}
      </dd>
    </div>
  );
}

/** The paper ticket: a top part and a stub that tears off. */
export default function TripTicket({
  operator,
  vehicle,
  corner,
  top,
  children,
  className = "",
}: {
  operator?: TicketOperator | null;
  vehicle?: string | null;
  corner?: ReactNode;
  top: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <article className={`${styles.ticket} ${className}`}>
      <div className={`${styles.top} px-5 pb-5 pt-4`}>
        {(operator || corner) && (
          <div className="mb-4 flex items-center gap-3">
            {operator && (
              <>
                <OperatorBadge operator={operator} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold leading-snug">
                    {operator.name}
                    <OperatorStars rating={operator.rating} />
                  </p>
                  {vehicle && <p className="truncate text-[13px] leading-snug text-slate-text">{vehicle}</p>}
                </div>
              </>
            )}
            {corner}
          </div>
        )}
        {top}
      </div>
      <div className={`${styles.stub} px-5 pb-5 pt-4`}>{children}</div>
    </article>
  );
}
