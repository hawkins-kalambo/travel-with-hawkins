"use client";

import { useEffect, useRef, useState } from "react";
import { formatMwk } from "@/lib/currency";
import { IconCheck } from "../Icon";
import { prefersLessMotion, useInView } from "./useInView";
import styles from "./home.module.css";

const steps = (fee: string | null) => [
  { title: "Choose your bus and seat", text: "Compare times and prices, then tap the seat you want." },
  { title: fee ? `Pay ${fee} to hold it` : "Pay the booking fee to hold it", text: "The booking fee is for each seat and isn't refundable if you cancel. Pay the bus fare online, or in cash when you board." },
  { title: "Show your ticket and board", text: "We send it by SMS. The conductor scans its QR code." },
];

// A picture of a ticket code, not a real one.
const SAMPLE_CODE =
  "M9 1h1v1h-1zM10 1h1v1h-1zM9 2h1v1h-1zM10 2h1v1h-1zM11 2h1v1h-1zM9 3h1v1h-1zM10 3h1v1h-1zM11 3h1v1h-1zM9 4h1v1h-1zM11 4h1v1h-1zM8 5h1v1h-1zM9 5h1v1h-1zM11 5h1v1h-1zM12 5h1v1h-1zM10 6h1v1h-1zM9 7h1v1h-1zM1 8h1v1h-1zM2 8h1v1h-1zM3 8h1v1h-1zM4 8h1v1h-1zM5 8h1v1h-1zM6 8h1v1h-1zM8 8h1v1h-1zM10 8h1v1h-1zM11 8h1v1h-1zM14 8h1v1h-1zM17 8h1v1h-1zM19 8h1v1h-1zM1 9h1v1h-1zM3 9h1v1h-1zM5 9h1v1h-1zM6 9h1v1h-1zM7 9h1v1h-1zM9 9h1v1h-1zM13 9h1v1h-1zM14 9h1v1h-1zM17 9h1v1h-1zM0 10h1v1h-1zM2 10h1v1h-1zM3 10h1v1h-1zM6 10h1v1h-1zM9 10h1v1h-1zM10 10h1v1h-1zM11 10h1v1h-1zM12 10h1v1h-1zM13 10h1v1h-1zM16 10h1v1h-1zM17 10h1v1h-1zM20 10h1v1h-1zM0 11h1v1h-1zM3 11h1v1h-1zM4 11h1v1h-1zM5 11h1v1h-1zM7 11h1v1h-1zM10 11h1v1h-1zM15 11h1v1h-1zM16 11h1v1h-1zM17 11h1v1h-1zM19 11h1v1h-1zM20 11h1v1h-1zM3 12h1v1h-1zM6 12h1v1h-1zM7 12h1v1h-1zM8 12h1v1h-1zM9 12h1v1h-1zM10 12h1v1h-1zM15 12h1v1h-1zM16 12h1v1h-1zM17 12h1v1h-1zM20 12h1v1h-1zM13 13h1v1h-1zM15 13h1v1h-1zM19 13h1v1h-1zM10 14h1v1h-1zM12 14h1v1h-1zM14 14h1v1h-1zM18 14h1v1h-1zM9 15h1v1h-1zM17 15h1v1h-1zM20 15h1v1h-1zM11 16h1v1h-1zM15 16h1v1h-1zM20 16h1v1h-1zM8 17h1v1h-1zM9 17h1v1h-1zM11 17h1v1h-1zM14 17h1v1h-1zM15 17h1v1h-1zM16 17h1v1h-1zM17 17h1v1h-1zM18 17h1v1h-1zM19 17h1v1h-1zM20 17h1v1h-1zM8 18h1v1h-1zM9 18h1v1h-1zM10 18h1v1h-1zM11 18h1v1h-1zM14 18h1v1h-1zM16 18h1v1h-1zM17 18h1v1h-1zM18 18h1v1h-1zM19 18h1v1h-1zM20 18h1v1h-1zM9 19h1v1h-1zM10 19h1v1h-1zM12 19h1v1h-1zM14 19h1v1h-1zM18 19h1v1h-1zM8 20h1v1h-1zM9 20h1v1h-1zM15 20h1v1h-1zM17 20h1v1h-1zM18 20h1v1h-1zM0 0h7v7h-7zM1 1v5h5v-5zM2 2h3v3h-3zM14 0h7v7h-7zM15 1v5h5v-5zM16 2h3v3h-3zM0 14h7v7h-7zM1 15v5h5v-5zM2 16h3v3h-3z";

/** "Booked in three steps", with a phone that plays each step. */
export default function BookingDemo({ bookingFee }: { bookingFee: number | null }) {
  const fee = bookingFee ? formatMwk(bookingFee) : null;
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!inView || held || prefersLessMotion()) return;
    const timer = window.setInterval(() => setStep((current) => (current + 1) % 3), 4200);
    return () => window.clearInterval(timer);
  }, [inView, held]);

  return (
    <section ref={sectionRef} aria-labelledby="steps-heading" className="mx-auto max-w-[1168px] px-5 pt-9 sm:px-6 lg:pt-[84px]">
      <div className="grid items-center gap-3 md:grid-cols-[1.25fr_1fr] md:gap-14">
        <h2 id="steps-heading" className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-navy md:self-end lg:text-[34px]">Booked in three steps</h2>
        <div className={`${styles.phoneBox} md:row-span-2`} aria-hidden="true">
          <Phone step={step} fee={fee} />
        </div>
        <ol className="-mx-2 grid gap-1 md:-mx-5 md:gap-2 md:self-start">
          {steps(fee).map((item, index) => {
            const active = index === step;
            return (
              <li key={item.title}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setHeld(true);
                    setStep(index);
                  }}
                  className={`flex w-full gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/50 md:p-5 ${active ? "bg-[#eef3fa]" : ""}`}
                >
                  <span className={`grid h-8 w-8 flex-none place-items-center rounded-full text-sm lg:h-10 lg:w-10 lg:text-[17px] font-extrabold transition-colors duration-300 ${active ? "bg-orange text-navy-midnight" : "bg-[#e4ecf7] text-navy"}`}>{index + 1}</span>
                  <span className="text-[13px] leading-snug text-[#33435c] lg:leading-normal lg:text-[17px]">
                    <strong className="mb-0.5 mt-1 block text-[15px] leading-snug lg:mt-1.5 text-navy-midnight lg:text-[21px]">{item.title}</strong>
                    {item.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

const TAKEN = [2, 3, 5, 11];
const CHOSEN = 8;

function Phone({ step, fee }: { step: number; fee: string | null }) {
  return (
    <div className="h-[446px] w-[286px] rounded-[44px] bg-navy-midnight p-[11px] text-navy-midnight shadow-[0_34px_70px_rgba(11,25,49,0.32)]">
      <div className="relative h-full overflow-hidden rounded-[34px] bg-white">
        {step === 0 && (
          <div className={styles.screen}>
            <p className="text-[17px] font-extrabold leading-tight">Choose your seat</p>
            <p className="mt-0.5 text-[13px] leading-snug text-slate-text">Mzuzu to Karonga, 08:00</p>
            <div className="mx-auto mt-3.5 w-[214px] rounded-b-[18px] rounded-t-[34px] border-2 border-[#c2cedf] bg-off-white px-4 pb-3.5 pt-4">
              <div className="grid grid-cols-[38px_38px_14px_38px] justify-center gap-x-1.5 gap-y-2">
                {Array.from({ length: 20 }, (_, index) => {
                  if (index % 4 === 2) return <span key={index} />;
                  const seat = index - Math.floor((index + 1) / 4) + 1;
                  const look = seat === CHOSEN ? `bg-orange ${styles.seat}` : TAKEN.includes(seat) ? "bg-[#c2cedf] text-slate-text" : "bg-white";
                  return (
                    <span key={index} className={`grid h-[34px] place-items-center rounded-b-md rounded-t-[9px] text-[13px] font-bold ${look}`}>
                      {seat}
                    </span>
                  );
                })}
              </div>
            </div>
            <p className="mt-3.5 flex justify-between text-[15px] font-extrabold">
              <span>Seat {CHOSEN}</span>
              <span>MWK 40,000</span>
            </p>
          </div>
        )}
        {step === 1 && (
          <div className={styles.screen}>
            <p className="text-[17px] font-extrabold leading-tight">Hold your seat</p>
            <div className="mt-3.5 rounded-2xl bg-[#eef3fa] p-4 leading-tight">
              <p className="text-[13px] text-slate-text">Booking fee</p>
              <p className="text-[27px] font-extrabold tracking-[-0.02em] text-navy">{fee ?? "MWK"}</p>
            </div>
            <div className="mt-3.5 grid gap-2">
              {["Airtel Money", "TNM Mpamba", "Bank card"].map((name, index) => (
                <p key={name} className={`flex h-12 items-center gap-2.5 rounded-xl border-2 px-3 text-sm font-bold ${index === 0 ? "border-orange" : "border-[#d3dce9]"}`}>
                  <span className={`h-4 w-4 rounded-full ${index === 0 ? "border-[5px] border-orange" : "border-2 border-[#9fb2ce]"}`} />
                  {name}
                </p>
              ))}
            </div>
            <p className={`${styles.press} mt-4 grid h-[50px] place-items-center rounded-[13px] bg-orange text-[15px] font-extrabold`}>Confirm Booking</p>
            <span className={styles.done}>
              <IconCheck className="h-9 w-9 text-white" />
            </span>
          </div>
        )}
        {step === 2 && (
          <div className={styles.screen}>
            <p className={`${styles.sms} rounded-[18px] rounded-tl-md bg-[#e9eef6] p-3.5 text-sm leading-normal`}>Your ticket is ready. Mzuzu to Karonga, seat {CHOSEN}, tomorrow at 08:00.</p>
            <div className={`${styles.pass} mt-3.5 rounded-[18px] bg-navy p-[18px] text-center text-white`}>
              <p className="text-[15px] font-extrabold leading-tight">Show this to board</p>
              <div className="relative mx-auto mt-3.5 h-[156px] w-[156px] overflow-hidden rounded-xl bg-white p-3">
                <svg viewBox="0 0 21 21" width="132" height="132" fill="#0B1931" shapeRendering="crispEdges">
                  <path d={SAMPLE_CODE} />
                </svg>
                <span className={styles.scan} />
              </div>
              <p className="mt-3 text-[13px] leading-tight text-[#dce5f3]">Seat {CHOSEN}, Mzuzu to Karonga</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
