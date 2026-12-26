"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { IconCar, IconChevronRight, IconCompass, IconPlane } from "../Icon";
import { prefersLessMotion, useInView } from "./useInView";
import styles from "./home.module.css";

const SERVICES = [
  { href: "/airport-taxi", picture: "/scene/airport.svg", Icon: IconPlane, title: "Airport & taxi", text: "A driver meets you at Lilongwe or Blantyre airport." },
  { href: "/car-hire", picture: "/scene/car-hire.svg", Icon: IconCar, title: "Car hire", text: "With a driver, or drive yourself." },
  { href: "/tours", picture: "/scene/tours.svg", Icon: IconCompass, title: "Tours", text: "Lake Malawi, Liwonde and Mulanje." },
];

/** Airport, car hire and tours, sharing one moving picture that changes with the service. */
export default function MoreServices() {
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef);
  const [shown, setShown] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!inView || held || prefersLessMotion()) return;
    const timer = window.setInterval(() => setShown((current) => (current + 1) % SERVICES.length), 4200);
    return () => window.clearInterval(timer);
  }, [inView, held]);

  const hold = (index: number) => {
    setHeld(true);
    setShown(index);
  };

  return (
    <section ref={sectionRef} aria-labelledby="services-heading" className={`${styles.rise} mx-auto max-w-[1168px] px-5 pt-9 sm:px-6 lg:pt-[84px]`}>
      <h2 id="services-heading" className="mb-3 text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-navy lg:mb-6 lg:text-[34px]">More than buses</h2>
      <div className="grid items-center gap-2 md:grid-cols-[1.25fr_1fr] md:gap-9">
        <div className="relative h-[158px] overflow-hidden rounded-2xl lg:rounded-[26px] bg-[#bfe0f4] sm:h-[340px] lg:h-[420px]" aria-hidden="true">
          {SERVICES.map((service, index) => (
            // eslint-disable-next-line @next/next/no-img-element -- small animated drawings; next/image would flatten them
            <img
              key={service.href}
              src={service.picture}
              alt=""
              width={560}
              height={400}
              loading="lazy"
              decoding="async"
              className={`absolute inset-0 h-full w-full object-cover object-bottom transition-opacity duration-700 ${index === shown ? "" : "opacity-0"}`}
            />
          ))}
        </div>
        <ul className="-mx-2 grid gap-1 md:mx-0 md:gap-1.5">
          {SERVICES.map(({ href, Icon, title, text }, index) => {
            const active = index === shown;
            return (
              <li key={href}>
                <Link
                  href={href}
                  onMouseEnter={() => hold(index)}
                  onFocus={() => hold(index)}
                  className={`flex items-center gap-3 rounded-2xl px-2.5 py-2.5 text-navy-midnight transition-colors duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50 lg:px-[18px] lg:py-[22px] ${active ? "bg-[#eef3fa]" : ""}`}
                >
                  <span className={`grid h-10 w-10 flex-none place-items-center rounded-xl lg:h-[50px] lg:w-[50px] lg:rounded-[14px] transition-colors duration-300 ${active ? "bg-orange text-navy-midnight" : "bg-orange-soft text-orange-text"}`}>
                    <Icon className="h-5 w-5 lg:h-[25px] lg:w-[25px]" />
                  </span>
                  <span className="flex-1">
                    <span className="block text-[15px] font-bold leading-snug lg:text-[21px]">{title}</span>
                    <span className="block text-[13px] leading-snug text-[#42526b] lg:text-base">{text}</span>
                  </span>
                  <IconChevronRight className="h-[18px] w-[18px] flex-none text-navy lg:h-[22px] lg:w-[22px]" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
