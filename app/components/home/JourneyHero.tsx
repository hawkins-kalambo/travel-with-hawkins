"use client";

import { useEffect, useRef } from "react";
import { nextSky, sceneFor, skyAt, type Backdrop } from "@/lib/journeyScene";
import Coach from "./Coach";
import { useInView } from "./useInView";
import styles from "./home.module.css";

const ROAD = "/scene/road.svg";

// Sets the sky before the page is painted, so it never flashes from one time
// of day to another. The hours match skyAt() in lib/journeyScene.ts.
const SKY_SCRIPT =
  "(function(e){var h=(new Date().getUTCHours()+2)%24;e.setAttribute('data-sky',h>=5&&h<9?'morning':h>=9&&h<16?'day':h>=16&&h<19?'sunset':'night')})(document.currentScript.parentElement)";

const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 137) % 1280, y: (i * 61) % 300, r: 1 + (i % 3) * 0.5 }));
const GLINTS = Array.from({ length: 16 }, (_, i) => ({ left: (i * 211) % 1540, top: 146 + ((i * 17) % 48), width: 26 + ((i * 29) % 62), delay: -((i * 7) % 30) / 10 }));

/** One strip of the landscape, twice in a row so it can loop without a seam. */
function Layer({ id, fill, seconds, children }: { id: string; fill: string; seconds: number; children?: React.ReactNode }) {
  return (
    <div className={styles.layer} style={{ animationDuration: `${seconds}s` }}>
      {[0, 1].map((copy) => (
        <div key={copy} className="relative flex-none">
          <svg viewBox="0 0 1600 360" style={{ fill }}>
            <use href={`${ROAD}#${id}`} />
          </svg>
          {children}
        </div>
      ))}
    </div>
  );
}

const BACKDROPS: Backdrop[] = ["lake", "lilongwe", "blantyre", "plateau", "pines"];

/**
 * The top of the homepage: the coach on the road through Malawi. The sky
 * follows the time in Malawi (tap the sun or moon to change it) and the view
 * and road sign follow the place the traveller picks.
 */
export default function JourneyHero({ destination }: { destination: string }) {
  const heroRef = useRef<HTMLElement>(null);
  const inView = useInView(heroRef);
  const { backdrop, sign } = sceneFor(destination);

  useEffect(() => {
    // Coming back from another page doesn't run the script above.
    if (heroRef.current && !heroRef.current.dataset.sky) heroRef.current.dataset.sky = skyAt(new Date());
  }, []);

  const changeSky = () => {
    const hero = heroRef.current;
    if (hero) hero.dataset.sky = nextSky(hero.dataset.sky);
  };

  return (
    <section ref={heroRef} id="top" className={`${styles.hero} ${inView ? "" : styles.paused} -mt-16`} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: SKY_SCRIPT }} />
      <svg width="1280" height="300" className={styles.stars} aria-hidden="true">
        {STARS.map((star) => (
          <circle key={`${star.x}-${star.y}`} cx={star.x} cy={star.y} r={star.r} />
        ))}
      </svg>
      <button type="button" className={`${styles.sun} focus-visible:outline-4 focus-visible:outline-orange`} onClick={changeSky} aria-label="Change the time of day in the picture" />

      <div className={styles.world} aria-hidden="true">
        <Layer id="far" fill="var(--far)" seconds={140} />
        {BACKDROPS.map((id) => (
          <div key={id} className={`${styles.backdrop} ${id === backdrop ? styles.shown : ""}`}>
            <Layer id={id} fill="var(--back)" seconds={90}>
              {id === "lake" &&
                GLINTS.map((glint) => (
                  <i key={glint.left} className={styles.glint} style={{ left: glint.left, top: glint.top, width: glint.width, animationDelay: `${glint.delay}s` }} />
                ))}
            </Layer>
          </div>
        ))}
        <Layer id="mid" fill="var(--mid)" seconds={48} />
        <Layer id="near" fill="var(--near)" seconds={13}>
          <span className={`${styles.sign} ${sign.length > 8 ? styles.long : ""}`}>
            {sign}
            <span>→</span>
          </span>
        </Layer>
        <div className={styles.tarmac} />
        <div className={styles.coach}>
          <Coach />
        </div>
      </div>

      <div className="pointer-events-none relative mx-auto max-w-[1168px] px-5 pt-[82px] sm:px-6 lg:pt-[124px]">
        <h1 className="max-w-[640px] text-[clamp(2.3rem,10.8vw,2.75rem)] font-extrabold leading-none tracking-[-0.038em] lg:text-[76px]">
          Travel Malawi, <span className={`whitespace-nowrap ${styles.accent}`}>the easy way</span>
        </h1>
        <p className="mt-5 hidden max-w-[460px] text-[19px] leading-normal lg:block">Bus tickets, car hire, airport pickups and tours, booked in one place.</p>
      </div>
    </section>
  );
}
