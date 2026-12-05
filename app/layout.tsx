import type { Metadata, Viewport } from "next";
import StructuredData from "./components/StructuredData";
import { buildWhatsAppLink, whatsAppBotNumberDisplay } from "@/lib/whatsappLink";
import "./globals.css";

const siteUrl = "https://travelwithhawkins.com";
const siteName = "Travel With Hawkins";
const siteTitle = "Travel With Hawkins | Book Bus Travel Across Malawi";
const siteDescription = "Travel Malawi, the easy way. Compare trusted bus operators, choose your bus and book your seat online — town to town across Malawi, and to and from university campuses.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: "%s | Travel With Hawkins",
  },
  description: siteDescription,
  manifest: "/manifest.json",
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    url: siteUrl,
    siteName,
    locale: "en_MW",
    type: "website",
    images: [
      {
        url: `${siteUrl}/hero.png`,
        width: 1672,
        height: 941,
        alt: "Travellers boarding a coach with Travel With Hawkins in Malawi",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: [`${siteUrl}/hero.png`],
  },
  icons: {
    icon: [{ url: "/icon.png", sizes: "512x512", type: "image/png" }],
    shortcut: "/favicon.ico",
    apple: [{ url: "/icon.png", sizes: "512x512", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a4d8c",
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: siteName,
  url: siteUrl,
  logo: `${siteUrl}/logo.png`,
  description: siteDescription,
  email: "contact@travelwithhawkins.com",
  telephone: ["+265886470843", "+265989127308"],
  contactPoint: [
    {
      "@type": "ContactPoint",
      telephone: "+265886470843",
      contactType: "customer service",
      areaServed: "MW",
      availableLanguage: "English",
    },
    {
      "@type": "ContactPoint",
      telephone: whatsAppBotNumberDisplay(),
      contactType: "customer service",
      areaServed: "MW",
      availableLanguage: "English",
      url: buildWhatsAppLink(""),
    },
  ],
  areaServed: {
    "@type": "Country",
    name: "Malawi",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <StructuredData data={organizationSchema} />
        {children}
      </body>
    </html>
  );
}
