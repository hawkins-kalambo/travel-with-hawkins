// The buttons and white panels used on every page of the booking journey.

const button = "inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-6 text-center text-base font-extrabold transition focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60";
/** The one next step on a page. */
export const primaryButton = `${button} bg-orange text-navy-midnight hover:bg-orange-bright focus-visible:ring-navy/40`;
/** Any other action. */
export const secondaryButton = `${button} border-[1.5px] border-navy bg-white text-navy hover:bg-[#eef3fa] focus-visible:ring-orange/40`;
export const panel = "print:mb-4 print:break-inside-avoid rounded-[20px] bg-white p-5 shadow-[0_4px_14px_rgba(11,25,49,0.07)] sm:p-7";
export const panelTitle = "text-lg font-extrabold leading-tight tracking-[-0.01em] text-navy";
export const fieldLabel = "mb-1.5 block text-sm font-semibold text-navy-midnight";
/** 16px text, so phones don't zoom into the field. */
export const fieldInput = "min-h-[50px] w-full rounded-xl border-[1.5px] border-[#b9c5d8] bg-white px-3.5 py-2.5 text-base text-navy-midnight outline-none transition placeholder:text-[#7486a0] focus:border-navy focus:ring-4 focus:ring-navy/15 disabled:bg-[#eef3fa]";
