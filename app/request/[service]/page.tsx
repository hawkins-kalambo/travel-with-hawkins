import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ServiceRequestForm from "../../components/services/ServiceRequestForm";
import { serviceFromSlug, SERVICE_LABEL, type ServiceKind } from "@/lib/serviceRequests";

// /request/taxi, /request/airport-pickup, /request/airport-dropoff,
// /request/car-hire, /request/tour: the request form on its own page, for the
// link the WhatsApp bot sends and for the home page's service tabs.

const INTRO: Record<ServiceKind, string> = {
  taxi: "Tell us where and when. We'll call you back shortly with a driver and the price.",
  airport_pickup: "Tell us your flight and where you're going. A trusted driver meets you at arrivals.",
  airport_dropoff: "Tell us where to pick you up and your flight time. We'll get you there in good time.",
  car_hire: "Tell us the town, the days and whether you need a driver. We'll find a car from a checked partner.",
  tour: "Tell us where you'd like to go and when. We arrange a private vehicle and a trusted driver.",
};

const GROUP: Record<ServiceKind, ServiceKind[]> = {
  taxi: ["taxi", "airport_pickup", "airport_dropoff"],
  airport_pickup: ["airport_pickup", "airport_dropoff", "taxi"],
  airport_dropoff: ["airport_pickup", "airport_dropoff", "taxi"],
  car_hire: ["car_hire"],
  tour: ["tour"],
};

export async function generateMetadata({ params }: { params: Promise<{ service: string }> }): Promise<Metadata> {
  const service = serviceFromSlug((await params).service);
  return { title: service ? `Request ${SERVICE_LABEL[service].toLowerCase()} | Travel With Hawkins` : "Travel With Hawkins" };
}

export default async function RequestPage({ params }: { params: Promise<{ service: string }> }) {
  const service = serviceFromSlug((await params).service);
  if (!service) notFound();
  return (
    <main className="min-h-screen bg-off-white pb-16">
      <div className="mx-auto max-w-2xl px-4 pt-8 sm:px-6">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-text">Request</p>
        <h1 className="mt-1 text-2xl font-black text-navy sm:text-3xl">{SERVICE_LABEL[service]}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{INTRO[service]}</p>
        <div className="mt-6">
          <ServiceRequestForm services={GROUP[service]} initial={service} />
        </div>
      </div>
    </main>
  );
}
