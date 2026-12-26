import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ServiceDesk from "../../components/services/ServiceDesk";
import { serviceFromSlug, SERVICE_LABEL, type ServiceKind } from "@/lib/serviceRequests";

// /request/taxi, /request/airport-pickup, /request/airport-dropoff,
// /request/car-hire, /request/tour: the request form on its own page, for the
// link the WhatsApp bot sends and for the home page's service tabs.

const WORDS: Record<ServiceKind, { title: string; subtitle: string }> = {
  taxi: { title: "Get a taxi", subtitle: "Tell us where and when. We call you with a driver and the price." },
  airport_pickup: { title: "Airport pickup", subtitle: "Tell us your flight. Your driver waits with your name on a sign." },
  airport_dropoff: { title: "Ride to the airport", subtitle: "Tell us your flight, and leave in good time." },
  car_hire: { title: "Hire a car", subtitle: "Tell us the town, the days and who drives." },
  tour: { title: "See Malawi", subtitle: "Tell us where you want to go, and how many you are." },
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
  return service ? { title: `Request ${SERVICE_LABEL[service].toLowerCase()}` } : {};
}

export default async function RequestPage({ params }: { params: Promise<{ service: string }> }) {
  const service = serviceFromSlug((await params).service);
  if (!service) notFound();
  return (
    <main className="min-h-screen bg-off-white pb-16 text-navy-midnight">
      <ServiceDesk services={GROUP[service]} initial={service} {...WORDS[service]} />
    </main>
  );
}
