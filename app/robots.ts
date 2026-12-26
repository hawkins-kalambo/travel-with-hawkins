import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteUrl";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/"],
        disallow: [
          "/admin/",
          "/ambassador/",
          "/api/",
          "/auth/",
          "/board",
          "/communication/",
          "/customer/",
          "/operator",
          "/rate/",
          "/t/",
          "/login",
          "/reset-password",
          "/update-password",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
