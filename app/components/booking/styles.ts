// The buttons and white panels used on every page of the booking journey.

const button = "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-6 text-center text-base font-extrabold transition focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60";
/** The one next step on a page. */
export const primaryButton = `${button} bg-orange text-navy-midnight hover:bg-orange-bright focus-visible:ring-navy/40`;
/** Any other action. */
export const secondaryButton = `${button} border-[1.5px] border-navy bg-white text-navy hover:bg-[#eef3fa] focus-visible:ring-orange/40`;
export const panel = "rounded-[20px] bg-white p-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:p-7";
export const panelTitle = "text-lg font-extrabold leading-tight tracking-[-0.01em] text-navy";
