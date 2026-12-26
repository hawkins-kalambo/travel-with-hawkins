"use client";

import { useEffect, useState } from "react";

type Partner = { id: string; name: string; logoUrl: string };
type PartnersResponse = { success: boolean; partners: Partner[]; stats?: { routes: number; towns: number } };

// Below this many partners the strip would show the same logo side by side,
// so the logos sit in a still, centred row instead.
const MIN_FOR_SCROLL = 5;
// From this many, each row gets its own half of the partners; below it, both
// rows show everyone (the second in reverse order) so the rows still differ.
const SPLIT_FROM = 12;
// Each copy of a row is at least this many logos wide, wider than any screen.
const MIN_PER_ROW = 12;

function Logo({ partner, hidden = false }: { partner: Partner; hidden?: boolean }) {
  return (
    <li aria-hidden={hidden || undefined} className="flex h-14 w-28 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 sm:h-24 sm:w-48">
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage */}
      <img src={partner.logoUrl} alt={hidden ? "" : partner.name} title={partner.name} loading="lazy" className="max-h-9 max-w-full object-contain sm:max-h-14" />
    </li>
  );
}

/** One looping row: the list repeated to fill the screen, then rendered twice for a seamless loop. */
function Row({ partners, reverse, labelled }: { partners: Partner[]; reverse: boolean; labelled: boolean }) {
  const copy = Array.from({ length: Math.ceil(MIN_PER_ROW / partners.length) }, () => partners).flat();
  return (
    <ul
      className="twh-marquee flex w-max gap-4"
      style={{ ["--twh-marquee-duration" as string]: `${Math.max(30, copy.length * 4)}s`, animationDirection: reverse ? "reverse" : undefined }}
      aria-hidden={labelled ? undefined : true}
      aria-label={labelled ? "Partner operators" : undefined}
    >
      {copy.map((p, i) => <Logo key={`a-${p.id}-${i}`} partner={p} hidden={!labelled || i >= partners.length} />)}
      {copy.map((p, i) => <Logo key={`b-${p.id}-${i}`} partner={p} hidden />)}
    </ul>
  );
}

/**
 * "On the road with our partners": the bus companies and operators the admin
 * chose to show, as two rows of logos rolling in opposite directions, with a
 * few real figures. Shows nothing until at least one partner is switched on.
 */
export default function OperatorPartnersSection() {
  const [data, setData] = useState<PartnersResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/partners")
      .then((r) => r.json() as Promise<PartnersResponse>)
      .then((body) => { if (!cancelled && body.success) setData(body); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const partners = data?.partners ?? [];
  if (partners.length === 0) return null;

  const scrolls = partners.length >= MIN_FOR_SCROLL;
  const half = Math.ceil(partners.length / 2);
  const rows =
    partners.length >= SPLIT_FROM ? [partners.slice(0, half), partners.slice(half)] : [partners, [...partners].reverse()];
  const stats = [
    { value: String(partners.length), label: partners.length === 1 ? "partner operator" : "partner operators" },
    ...(data?.stats?.routes ? [{ value: String(data.stats.routes), label: data.stats.routes === 1 ? "route on sale" : "routes on sale" }] : []),
    ...(data?.stats?.towns ? [{ value: String(data.stats.towns), label: "towns and cities" }] : []),
  ];

  return (
    <section aria-labelledby="partners-heading" className="bg-white px-4 py-9 sm:px-8 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="partners-heading" className="text-[21px] font-extrabold tracking-[-0.02em] text-navy sm:text-3xl">On the road with our partners</h2>
          <p className="mt-1 text-sm text-slate-text sm:text-base">Trusted bus companies and transport operators sell their seats on Travel With Hawkins.</p>
        </div>

        <dl className="mx-auto mt-5 grid max-w-3xl grid-cols-3 gap-4 text-center">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <span className="block text-2xl font-black text-orange-text sm:text-4xl">{s.value}</span>
                <span className="mt-1 block text-xs font-semibold text-slate-text sm:text-sm">{s.label}</span>
              </dd>
            </div>
          ))}
        </dl>

        {scrolls ? (
          <div
            className="twh-marquee-wrap relative mt-6 space-y-3 sm:mt-10 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
          >
            {rows.map((row, i) => (
              <Row key={i} partners={row} reverse={i === 1} labelled={partners.length >= SPLIT_FROM || i === 0} />
            ))}
          </div>
        ) : (
          <ul className="mt-6 flex flex-wrap justify-center gap-3 sm:mt-10" aria-label="Partner operators">
            {partners.map((p) => <Logo key={p.id} partner={p} />)}
          </ul>
        )}
      </div>
    </section>
  );
}
