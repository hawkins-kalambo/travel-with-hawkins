"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { IconChevronRight } from "../Icon";
import styles from "./home.module.css";

// The towns shown with a photo. `value` is the place name bookings use.
const DESTINATIONS = [
  { value: "Lilongwe", name: "Lilongwe", photo: "/images/routes/mzuzu-lilongwe.jpg", position: "50% 60%" },
  { value: "Blantyre", name: "Blantyre", photo: "/images/routes/mzuzu-blantyre.jpg", position: "40% 50%" },
  { value: "Mzuzu City", name: "Mzuzu", photo: "/images/destinations/mzuzu.jpg", position: "32% 50%" },
  { value: "Zomba", name: "Zomba", photo: "/images/routes/mzuzu-zomba.jpeg", position: "60% 50%" },
  { value: "Karonga", name: "Karonga", photo: "/images/routes/mzuzu-karonga.jpg", position: "70% 50%" },
];

const shade = "absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-b from-navy-midnight/0 to-navy-midnight/90";
const tile = "relative overflow-hidden rounded-3xl bg-navy text-left text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange";

/** Popular destinations: picking one fills in the search and changes the view at the top. */
export default function Destinations({ onPick }: { onPick: (place: string) => void }) {
  const [open, setOpen] = useState(0);

  return (
    <section aria-labelledby="destinations-heading" className="pt-14 lg:pt-[84px]">
      <div className="mx-auto mb-[18px] flex max-w-[1168px] flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 sm:px-6 lg:mb-6">
        <div>
          <h2 id="destinations-heading" className="text-[25px] font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[34px]">Popular destinations</h2>
          <p className="mt-1.5 text-[15px] leading-normal text-slate-text lg:text-[17px]">Choose a place and watch the road change.</p>
        </div>
        <Link href="/routes" className="hidden min-h-11 items-center gap-1.5 text-base font-bold text-navy hover:text-orange-text lg:inline-flex">
          See all routes
          <IconChevronRight className="h-[18px] w-[18px]" />
        </Link>
      </div>

      {/* Phones and tablets: swipe through the towns. */}
      <div className={`${styles.swipe} flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1.5 sm:px-6 lg:hidden`}>
        {DESTINATIONS.map((place) => (
          <button key={place.value} type="button" onClick={() => onPick(place.value)} className={`${tile} h-[366px] w-[278px] flex-none snap-center`}>
            <Image src={place.photo} alt="" fill sizes="278px" className="object-cover" style={{ objectPosition: place.position }} />
            <span className={shade} />
            <span className="absolute bottom-5 left-5">
              <span className="block text-3xl font-extrabold leading-none tracking-[-0.02em]">{place.name}</span>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-bold">
                Find buses
                <IconChevronRight className="h-[17px] w-[17px]" />
              </span>
            </span>
          </button>
        ))}
      </div>
      <Link href="/routes" className="mx-5 mt-2 inline-flex min-h-11 items-center gap-1.5 text-base font-bold text-navy sm:mx-6 lg:hidden">
        See all routes
        <IconChevronRight className="h-[18px] w-[18px]" />
      </Link>

      {/* Computers: photos that slide open. */}
      <div className="mx-auto hidden h-[440px] max-w-[1168px] gap-3 px-6 lg:flex">
        {DESTINATIONS.map((place, index) => {
          const active = index === open;
          return (
            <button
              key={place.value}
              type="button"
              onClick={() => onPick(place.value)}
              onMouseEnter={() => setOpen(index)}
              onFocus={() => setOpen(index)}
              className={`${tile} ${styles.panel} min-w-0 basis-0`}
              style={{ flexGrow: active ? 4.6 : 1 }}
            >
              <Image src={place.photo} alt="" fill sizes="600px" className="object-cover" style={{ objectPosition: place.position }} />
              <span className={shade} />
              <span className="absolute bottom-6 left-6">
                <span className={`block font-extrabold leading-none tracking-[-0.02em] transition-[font-size] duration-500 ${active ? "text-[34px]" : "text-xl"}`}>{place.name}</span>
                <span className={`mt-2.5 block whitespace-nowrap text-base font-semibold transition-opacity duration-300 ${active ? "" : "opacity-0"}`}>Find buses to {place.name}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
