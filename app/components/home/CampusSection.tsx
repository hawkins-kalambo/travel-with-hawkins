import Link from "next/link";
import styles from "./home.module.css";

const button = "inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-2 text-[13px] font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange sm:flex-none sm:px-[22px] sm:text-base lg:min-h-[50px]";

export default function CampusSection({ onFind }: { onFind: () => void }) {
  return (
    <section aria-labelledby="campus-heading" className={`${styles.rise} mx-auto max-w-[1168px] px-5 pt-8 sm:px-6 lg:pt-[84px]`}>
      <div className="grid overflow-hidden rounded-2xl bg-navy lg:rounded-3xl text-white md:grid-cols-2">
        <div className="order-2 flex flex-col justify-center px-4 pb-4 pt-4 md:order-1 lg:px-14 lg:py-12">
          <h2 id="campus-heading" className="text-[21px] font-extrabold leading-[1.12] tracking-[-0.02em] lg:text-[34px]">Campus trips, made easy</h2>
          <p className="mb-3.5 mt-1.5 text-sm leading-normal text-[#dce5f3] lg:mb-[22px] lg:mt-3 lg:text-[17px] lg:leading-relaxed">
            Going to campus, or home for the holidays? Pick your university as your From or To place, then book your seat.
          </p>
          <div className="flex gap-2 sm:gap-2.5">
            <button type="button" onClick={onFind} className={`${button} bg-white text-navy hover:bg-off-white`}>
              Find a campus trip
            </button>
            <Link href="/ambassador/apply" className={`${button} border-[1.5px] border-[#7e93b8] text-white hover:bg-white/10`}>
              Become an ambassador
            </Link>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- small animated drawing; next/image would flatten it */}
        <img src="/scene/campus.svg" alt="Students walking past their university to a waiting coach" width={560} height={400} loading="lazy" decoding="async" className="order-1 h-[148px] w-full object-cover object-bottom md:order-2 md:h-full md:min-h-[400px]" />
      </div>
    </section>
  );
}
