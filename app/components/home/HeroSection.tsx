"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { IconCheck } from "../Icon";

const HERO_WALLPAPERS = [
  { src: "/hero.png", position: "object-[68%_center] sm:object-[62%_center] lg:object-center" },
  { src: "/images/hero/hero1.jpg", position: "object-center" },
  { src: "/images/hero/hero3.jpg", position: "object-[42%_center] sm:object-center" },
  { src: "/images/hero/hero6.jpg", position: "object-[72%_center] sm:object-[65%_center] lg:object-center" },
];

const HERO_POINTS = ["Pay with Airtel Money, TNM Mpamba or card", "Ticket by SMS", "Help on WhatsApp"];

// Headline and promises only: the booking box (ServiceSearch) overlaps the
// bottom of this section, so there are no separate "Book" buttons here.
export default function HeroSection() {
  const [heroIndex, setHeroIndex] = useState(0);
  const heroCount = HERO_WALLPAPERS.length;

  useEffect(() => {
    const slider = setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroCount);
    }, 5500);
    return () => clearInterval(slider);
  }, [heroCount]);

  return (
    <section className="relative isolate overflow-hidden bg-navy-midnight text-white">
      {HERO_WALLPAPERS.map(({ src, position }, index) => (
        <Image
          key={src}
          src={src}
          fill
          priority={index === 0}
          sizes="100vw"
          className={`object-cover ${position} transition-opacity duration-1000 ease-in-out ${index === heroIndex ? "opacity-100" : "opacity-0"}`}
          alt=""
        />
      ))}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,25,49,0.78)_0%,rgba(11,25,49,0.55)_48%,rgba(11,25,49,0.88)_100%)] sm:bg-[linear-gradient(90deg,rgba(11,25,49,0.94)_0%,rgba(11,25,49,0.7)_48%,rgba(11,25,49,0.22)_100%)]" />
      <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-8 sm:pb-28 sm:pt-16 lg:pb-32 lg:pt-20">
        <h1 className="max-w-[760px] text-[clamp(2.1rem,5.5vw,4.25rem)] font-black leading-[1.04] tracking-[-0.03em]">
          Travel Malawi, <span className="whitespace-nowrap text-orange">the easy way</span>
        </h1>
        <p className="mt-4 max-w-[600px] text-base font-medium leading-7 text-white/90 sm:text-lg">
          Bus tickets, car hire, airport pickups and tours, booked in one place.
        </p>
        <ul className="mt-5 flex flex-col gap-2 text-sm font-medium text-white/90 sm:flex-row sm:flex-wrap sm:gap-x-6">
          {HERO_POINTS.map((point) => (
            <li key={point} className="flex items-center gap-2">
              <IconCheck className="h-4 w-4 shrink-0 text-orange" />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
