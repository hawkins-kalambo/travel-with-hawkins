import styles from "./home.module.css";

/** The Travel with Hawkins coach, drawn once and used on the moving road. */
export default function Coach() {
  return (
    <svg width="420" height="134" viewBox="0 0 420 134" className="block overflow-visible" aria-hidden="true">
      <path className={styles.beam} d="M392 84L760 58V150L392 96Z" fill="url(#coach-beam)"/>
      <defs>
      <linearGradient id="coach-beam" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stopColor="#FFE9B0" stopOpacity=".75"/>
      <stop offset="1" stopColor="#FFE9B0" stopOpacity="0"/>
      </linearGradient>
      </defs>
      <ellipse cx="204" cy="127" rx="200" ry="6" fill="#000000" opacity=".35"/>
      <g className={styles.bob}>
      <rect x="70" y="3" width="86" height="12" rx="5" fill="#C7D2E2"/>
      <path d="M24 12H338Q370 12 380 46L391 84Q394 108 378 108H20Q8 108 8 94V30Q8 12 24 12Z" fill="#FFFFFF"/>
      <path d="M8 84H391Q394 108 378 108H20Q8 108 8 94Z" fill="#0D2655"/>
      <path d="M8 84C120 84 200 82 262 66S350 62 384 60L391 84C340 74 300 84 250 93S90 96 8 96Z" fill="#F56600"/>
      <rect x="28" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <path d="M41 58v-6a9 7 0 0 1 18 0v6zM50 32a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <rect x="76" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <path d="M89 58v-6a9 7 0 0 1 18 0v6zM98 32a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <rect x="124" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <rect x="172" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <path d="M185 58v-6a9 7 0 0 1 18 0v6zM194 32a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <rect x="220" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <path d="M233 58v-6a9 7 0 0 1 18 0v6zM242 32a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <rect x="268" y="26" width="43" height="32" rx="4" fill="var(--glass)"/>
      <path d="M281 58v-6a9 7 0 0 1 18 0v6zM290 32a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <path d="M322 26H340Q360 27 368 50L371 62H322Z" fill="var(--glass)"/>
      <path d="M338 62v-7a9 8 0 0 1 18 0v7zM347 36a7 8 0 1 1-.1 0" fill="var(--people)"/>
      <path d="M318 22V106M280 62V106" stroke="#0D2655" strokeOpacity=".25" strokeWidth="1.500"/>
      <text x="30" y="77"  fontSize="14" fontWeight="800" fill="#0D2655">Travel with Hawkins</text>
      <path d="M362 18Q386 16 388 40V54H380V42Q380 26 362 26Z" fill="#F56600"/>
      <rect x="378" y="80" width="13" height="10" rx="4" fill="#FFE9B0"/>
      <rect x="8" y="80" width="6" height="12" rx="2" fill="#E5484D"/>
      </g>
      <g transform="translate(92 108)">
      <circle r="20" fill="#0A1220"/>
      <circle r="12" fill="#C7D2E2"/>
      <g className={styles.wheel}>
      <path d="M-10 0H10M0-10V10M-7-7L7 7M7-7L-7 7" stroke="#5B6B82" strokeWidth="2.500"/>
      </g>
      <circle r="4" fill="#0A1220"/>
      </g>
      <g transform="translate(306 108)">
      <circle r="20" fill="#0A1220"/>
      <circle r="12" fill="#C7D2E2"/>
      <g className={styles.wheel}>
      <path d="M-10 0H10M0-10V10M-7-7L7 7M7-7L-7 7" stroke="#5B6B82" strokeWidth="2.500"/>
      </g>
      <circle r="4" fill="#0A1220"/>
      </g>
      </svg>
  );
}

/** A tiny side view of the coach, for the search button and the tickets. */
export function MiniCoach({ width = 76, height = 26 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 76 26" aria-hidden="true">
      <path d="M4 3H62Q69 3 71 10L74 17V21H2V5Z" fill="#0D2655" />
      <path d="M8 7h9v6H8zM20 7h9v6h-9zM32 7h9v6h-9zM44 7h9v6h-9zM56 7h7l3 6H56z" fill="#FFFFFF" />
      <circle cx="16" cy="21" r="4.5" fill="#0B1931" />
      <circle cx="58" cy="21" r="4.5" fill="#0B1931" />
    </svg>
  );
}
