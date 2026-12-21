"use client";

import { useEffect, useState } from "react";

type Partner = { id: string; name: string; logoUrl: string };
type PartnersResponse = { success: boolean; partners: Partner[]; stats?: { routes: number; towns: number } };

// Below this many partners the strip would show the same logo side by side,
// so the logos sit in a still, centred row instead.
const MIN_FOR_SCROLL = 5;

function Logo({ partner, hidden = false }: { partner: Partner; hidden?: boolean }) {
  return (
    <li aria-hidden={hidden || undefined} className="flex h-20 w-40 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 sm:h-24 sm:w-48">
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage */}
      <img src={partner.logoUrl} alt={hidden ? "" : partner.name} title={partner.name} loading="lazy" className="max-h-12 max-w-full object-contain sm:max-h-14" />
    </li>
  );
}

/**
 * "On the road with our partners": the bus companies and operators the admin
 * chose to show, as a looping strip of logos, with a few real figures.
 * Shows nothing until at least one partner is switched on.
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
  // Repeat short lists so one copy is wider than the screen, then render it twice.
  const copy = scrolls ? Array.from({ length: Math.ceil(12 / partners.length) }, () => partners).flat() : partners;
  const stats = [
    { value: String(partners.length), label: partners.length === 1 ? "partner operator" : "partner operators" },
    ...(data?.stats?.routes ? [{ value: String(data.stats.routes), label: data.stats.routes === 1 ? "route on sale" : "routes on sale" }] : []),
    ...(data?.stats?.towns ? [{ value: String(data.stats.towns), label: "towns and cities" }] : []),
  ];

  return (
    <section aria-labelledby="partners-heading" className="bg-white px-4 py-14 sm:px-8 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="partners-heading" className="text-2xl font-black text-navy sm:text-3xl">On the road with our partners</h2>
          <p className="mt-2 text-slate-text">Trusted bus companies and transport operators sell their seats on Travel With Hawkins.</p>
        </div>

        <dl className="mx-auto mt-8 grid max-w-3xl grid-cols-3 gap-4 text-center">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="sr-only">{s.label}</dt>
              <dd>
                <span className="block text-3xl font-black text-orange-text sm:text-4xl">{s.value}</span>
                <span className="mt-1 block text-xs font-semibold text-slate-text sm:text-sm">{s.label}</span>
              </dd>
            </div>
          ))}
        </dl>

        {scrolls ? (
          <div className="twh-marquee-wrap relative mt-10 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <ul
              className="twh-marquee flex w-max gap-4"
              style={{ ["--twh-marquee-duration" as string]: `${Math.max(25, copy.length * 4)}s` }}
              aria-label="Partner operators"
            >
              {copy.map((p, i) => <Logo key={`a-${p.id}-${i}`} partner={p} hidden={i >= partners.length} />)}
              {copy.map((p, i) => <Logo key={`b-${p.id}-${i}`} partner={p} hidden />)}
            </ul>
          </div>
        ) : (
          <ul className="mt-10 flex flex-wrap justify-center gap-4" aria-label="Partner operators">
            {partners.map((p) => <Logo key={p.id} partner={p} />)}
          </ul>
        )}
      </div>
    </section>
  );
}
