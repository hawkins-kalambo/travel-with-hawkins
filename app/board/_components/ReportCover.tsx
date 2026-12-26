import { monthName } from "@/lib/board";
import { kwacha, type ReportSummary } from "@/lib/boardReport";
import { ALL_ROADS, LAKE_OUTLINE, LAND_AND_LAKE_OUTLINE, MALAWI_OUTLINE, MAP_HEIGHT, MAP_WIDTH, seatsOnRoads } from "@/lib/malawiMap";

/** The first page of the report, drawn for the screen: the month, its main numbers and the roads people travelled. */
export default function ReportCover({ report }: { report: ReportSummary }) {
  const { pieces, ends } = seatsOnRoads(report.roads);
  const most = Math.max(1, ...pieces.map((piece) => piece.seats));
  const facts = [
    { value: kwacha(report.totalIn), label: "came in" },
    { value: report.travelledSeats.toLocaleString("en-US"), label: report.travelledSeats === 1 ? "seat travelled" : "seats travelled" },
    { value: String(report.incidents), label: report.incidents === 1 ? "incident on the road" : "incidents on the road" },
  ];
  return (
    <div className="relative overflow-hidden bg-navy-midnight p-5 text-white sm:p-8">
      <svg viewBox={`-6 -6 ${MAP_WIDTH + 12} ${MAP_HEIGHT + 12}`} aria-hidden="true" className="pointer-events-none absolute bottom-3 right-2 top-3 h-[calc(100%-1.5rem)] w-auto sm:right-8">
        <path d={LAND_AND_LAKE_OUTLINE} fill="#1b3f7c" />
        <path d={MALAWI_OUTLINE} fill="#1b3f7c" />
        <path d={LAKE_OUTLINE} fill="#4c8ac2" />
        <path d={ALL_ROADS} fill="none" stroke="#86a6d8" strokeWidth={2.2} strokeLinecap="round" />
        {pieces.map(({ curve: [a, b, c, d], seats }, index) => (
          <path key={index} d={`M${a}C${b} ${c} ${d}`} fill="none" stroke="#f56600" strokeWidth={5 + (seats / most) * 5} strokeLinecap="round" />
        ))}
        {ends.map((end) => <circle key={end.name} cx={end.at[0]} cy={end.at[1]} r={8} fill="#fff" stroke="#0b1931" strokeWidth={3} />)}
      </svg>
      <div className="relative max-w-[62%] sm:max-w-[60%]">
        <p className="text-[15px] font-bold text-[#ffb873]">Monthly report</p>
        <h2 className={`mt-1 ${monthName(report.month).length > 8 ? "text-[clamp(1.6rem,7.4vw,3.25rem)]" : "text-[clamp(2rem,9.5vw,3.5rem)]"} font-extrabold leading-none tracking-[-0.02em]`}>{monthName(report.month)}</h2>
        <p className="mt-1 text-2xl font-extrabold leading-none text-[#8ba4d3] sm:text-3xl">{report.month.slice(0, 4)}</p>
        <p className="mt-4 border-t-4 border-orange pt-3 text-lg font-bold leading-snug [border-image:linear-gradient(to_right,#f56600_44px,transparent_44px)_1] sm:text-xl">{report.headline}.</p>
        <dl className="mt-5 grid gap-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col-reverse">
              <dt className="text-sm text-[#c3cfe1]">{fact.label}</dt>
              <dd className="text-xl font-extrabold leading-tight sm:text-2xl">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
