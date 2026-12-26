import { IconMail, IconPhone, IconWhatsApp } from "../Icon";
import { CONTACT_EMAIL, CONTACT_PHONES } from "@/lib/contactDetails";
import { buildWhatsAppLink, whatsAppBotNumberDisplay } from "@/lib/whatsappLink";

const row = "flex min-h-[68px] items-center gap-4 rounded-2xl px-4 py-3 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange";
const icon = "grid h-11 w-11 flex-none place-items-center rounded-xl";

/** Every way to reach a person: WhatsApp first, then phone and email. */
export default function TalkToUs({ title = "Talk to us" }: { title?: string }) {
  return (
    <section aria-label={title} className="rounded-[20px] bg-navy p-5 text-white sm:p-7">
      <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em]">{title}</h2>
      <p className="mt-1.5 text-base leading-snug text-white/85">Have your booking ID ready if you have one.</p>
      <div className="mt-4 grid gap-2.5">
        <a href={buildWhatsAppLink("Hello Travel With Hawkins, I need help with ")} target="_blank" rel="noopener noreferrer" className={`${row} bg-[#168c4b] hover:bg-[#11723d]`}>
          <span className={`${icon} bg-white/15`}><IconWhatsApp className="h-6 w-6" /></span>
          <span><span className="block text-lg font-extrabold leading-tight">WhatsApp</span><span className="block text-[15px] text-white">{whatsAppBotNumberDisplay()}</span></span>
        </a>
        {CONTACT_PHONES.map((phone) => (
          <a key={phone.href} href={phone.href} className={`${row} bg-white/10 hover:bg-white/15`}>
            <span className={`${icon} bg-orange text-navy-midnight`}><IconPhone className="h-5 w-5" /></span>
            <span><span className="block text-lg font-extrabold leading-tight">Call {phone.label}</span></span>
          </a>
        ))}
        <a href={`mailto:${CONTACT_EMAIL}`} className={`${row} bg-white/10 hover:bg-white/15`}>
          <span className={`${icon} bg-orange text-navy-midnight`}><IconMail className="h-5 w-5" /></span>
          <span className="min-w-0"><span className="block text-lg font-extrabold leading-tight">Email</span><span className="block text-[15px] leading-snug text-white/85">{CONTACT_EMAIL.split("@")[0]}<wbr />@{CONTACT_EMAIL.split("@")[1]}</span></span>
        </a>
      </div>
    </section>
  );
}
