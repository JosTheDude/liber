import "server-only";
import type { Metadata } from "next";
import { env } from "~/env";

export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "Book a time" };

/** Public address of this Liber, for absolute links in metadata. Null outside a request (build). */
export function siteUrl(): URL | null {
  try {
    return new URL(env.APP_URL);
  } catch {
    return null;
  }
}

/** Title, description, canonical URL and share cards for one public page. */
export function pageMeta({
  title,
  description,
  path,
  siteName,
  index = true,
}: {
  title: string;
  description?: string;
  path: string;
  siteName: string;
  index?: boolean;
}): Metadata {
  const images = [OG_IMAGE];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    robots: index ? undefined : { index: false, follow: false },
    openGraph: {
      type: "website",
      siteName,
      title,
      description,
      url: path,
      images,
      locale: "en_US",
    },
    twitter: { card: "summary_large_image", title, description, images: images.map((i) => i.url) },
  };
}
