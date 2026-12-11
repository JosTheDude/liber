import type { MetadataRoute } from "next";
import { siteUrl } from "~/server/meta";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/login", "/api/", "/booking/"] },
    sitemap: base ? new URL("/sitemap.xml", base).toString() : undefined,
  };
}
