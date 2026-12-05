import type { Metadata } from "next";
import Link from "next/link";
import WhatsAppButton from "../components/WhatsAppButton";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { formatMwk } from "@/lib/currency";
import { operatorsLine, routeCardsFromRows, type RouteCard, type RouteRowLike } from "@/lib/routeCards";
import { FALLBACK_ROUTE_CARDS } from "../components/home/PopularRoutesSection";

export const metadata: Metadata = {
  title: "Routes & Destinations",
  description: "Browse bus routes across Malawi — town-to-town trips and campus trips — with fares from every bus company on Travel With Hawkins.",
  alternates: {
    canonical: "/routes",
  },
};

// Rebuilt at most every 5 minutes, so new routes and fares from the admin
// panel show up without a redeploy.
export const revalidate = 300;

async function loadRouteCards(): Promise<RouteCard[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("routes")
      .select(
        "id, origin_district, destination_district, direction, route_type, fare, is_popular, popular_order, status, university:universities(name, short_code, status), operator:operators(display_name, status)"
      )
      .eq("status", "active");
    if (error) throw error;
    return routeCardsFromRows((data ?? []) as unknown as RouteRowLike[]);
  } catch (error) {
    console.error("Failed to load routes for /routes", error);
    return [];
  }
}

function RouteList({ title, routes }: { title: string; routes: RouteCard[] }) {
  if (routes.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {routes.map((route) => (
          <article key={route.key} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-6">
            <h3 className="text-lg font-bold text-slate-900">
              {route.fromLabel} <span className="text-[#0f3f78]">→</span> {route.toLabel}
            </h3>
            <p className="mt-1 text-sm text-slate-600">{operatorsLine(route.operators)}</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{route.fare ? `From ${formatMwk(route.fare)}` : "Fare on request"}</p>
            <Link
              href={`/trips?${new URLSearchParams({ from: route.from, to: route.to }).toString()}`}
              className="mt-4 inline-flex w-fit items-center rounded-xl bg-[#0f3f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0a2d56]"
            >
              See trips
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}

export default async function RoutesPage() {
  const live = await loadRouteCards();
  const routes = live.length > 0 ? live : FALLBACK_ROUTE_CARDS;
  const townRoutes = routes.filter((route) => !route.campus);
  const campusRoutes = routes.filter((route) => route.campus);

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-16">
      <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#0f3f78]">Routes</p>
        <h1 className="mt-3 text-3xl font-black text-slate-900">Bus routes across Malawi</h1>
        <p className="mt-4 max-w-3xl text-lg text-slate-600">
          Travel with Hawkins connects you with trusted bus operators between Malawi&apos;s towns and cities, with bookings that are easy to arrange and track.
          More routes are being added as new operators join.
        </p>

        <RouteList title="Town to town" routes={townRoutes} />
        <RouteList title="Campus trips" routes={campusRoutes} />

        <p className="mt-10 text-sm text-slate-600">
          Don&apos;t see your route?{" "}
          <Link href="/trips" className="font-semibold text-[#0f3f78] underline">
            Search any two towns
          </Link>{" "}
          and request it — we&apos;ll let you know when a bus company runs it.
        </p>
      </div>
      <WhatsAppButton />
    </main>
  );
}
