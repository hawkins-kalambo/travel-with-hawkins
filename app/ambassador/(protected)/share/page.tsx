"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { formatMwk } from "@/lib/currency";
import { plainPlace, shareLink, shortPlace, whatsAppLink } from "@/lib/ambassadorEarnings";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { Choice, Panel } from "@/app/components/portal/look";
import { useAmbassador } from "../../_components/AmbassadorProvider";
import CopyButton from "../../_components/CopyButton";
import StatusPicture from "../../_components/StatusPicture";
import { messageFor, THEMES, tripMessage, type Theme } from "../../_components/messages";

export default function AmbassadorSharePage() {
  const { me, code, link, origin, trips } = useAmbassador();
  const [theme, setTheme] = useState<Theme>("any");
  const words = THEMES.find((item) => item.value === theme)!.poster;
  const message = messageFor(theme, link, code);
  return (
    <div className="grid gap-4">
      <div className="lg:max-w-xl"><Choice label="Who are you inviting?" value={theme} onChange={setTheme} options={THEMES} /></div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-6">
        <Panel title="For your status" note="People scan the square, or type your code when they book.">
          <div className="mt-5"><StatusPicture words={words} code={code} name={me.full_name ?? ""} link={link} /></div>
        </Panel>
        <div className="grid min-w-0 gap-4 lg:gap-6">
          <Panel title="For chats and groups">
            <p className="mt-4 whitespace-pre-line rounded-2xl rounded-tl-md bg-[#e6f4ec] px-4 py-3.5 text-base leading-relaxed [overflow-wrap:anywhere]">{message}</p>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <a href={whatsAppLink(message)} target="_blank" rel="noopener noreferrer" className={primaryButton}><MessageCircle size={20} aria-hidden="true" /> Send on WhatsApp</a>
              <CopyButton text={message} label="Copy the message" className={secondaryButton} />
            </div>
          </Panel>
          {trips && trips.length > 0 && (
            <Panel title="What you earn" note="For each booking somebody pays. Send a trip to someone going there.">
              <ul className="mt-2 divide-y divide-[#e6ebf3]">
                {trips.map((trip) => {
                  const send = whatsAppLink(tripMessage(plainPlace(trip.from), plainPlace(trip.to), shareLink(origin, code, trip), code));
                  return (
                    <li key={`${trip.from}-${trip.to}-${trip.amount}`} className="flex items-center justify-between gap-3 py-3">
                      <p className="min-w-0 text-base font-bold leading-snug [overflow-wrap:anywhere]">{shortPlace(trip.from)} {trip.bothWays ? "and" : "to"} {shortPlace(trip.to)}<span className="block text-[15px] font-extrabold text-[#0f6b38]">{trip.type === "percentage" ? `${trip.amount}% of the fare` : formatMwk(trip.amount)}</span></p>
                      <a href={send} target="_blank" rel="noopener noreferrer" aria-label={`Send ${trip.from} and ${trip.to} on WhatsApp`} className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-xl border-[1.5px] border-[#b9c5d8] px-3.5 text-[15px] font-bold text-navy transition hover:border-navy focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40"><MessageCircle size={18} aria-hidden="true" /> Send</a>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
