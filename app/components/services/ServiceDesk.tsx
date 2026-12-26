"use client";

import { useState, type ReactNode } from "react";
import type { ServiceKind } from "@/lib/serviceRequests";
import { ServiceHero } from "./ServicePage";
import ServiceRequestForm from "./ServiceRequestForm";

const PICTURE: Record<ServiceKind, string> = {
  airport_pickup: "/scene/airport.svg",
  airport_dropoff: "/scene/airport.svg",
  taxi: "/scene/taxi.svg",
  car_hire: "/scene/car-hire.svg",
  tour: "/scene/tours.svg",
};

/** The scene and the request form together, so the scene follows the service that is chosen. */
export default function ServiceDesk({ services, initial, title, subtitle, listed, requestTitle }: { services: ServiceKind[]; initial?: ServiceKind; title: string; subtitle: string; /** What partners offer now, shown before the form. */ listed?: ReactNode; requestTitle?: string }) {
  const [service, setService] = useState<ServiceKind>(initial ?? services[0]);
  return (
    <>
      <ServiceHero title={title} subtitle={subtitle} picture={PICTURE[service]} />
      <div className={`relative mx-auto grid max-w-6xl gap-10 px-4 sm:px-8 ${listed ? "pt-8 lg:pt-12" : "-mt-6 lg:-mt-8"}`}>
        {listed}
        <section id="request" className="scroll-mt-20">
          {listed && requestTitle && <h2 className="mb-4 text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[30px]">{requestTitle}</h2>}
          <ServiceRequestForm services={services} initial={initial} onService={setService} />
        </section>
      </div>
    </>
  );
}
