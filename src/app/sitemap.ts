import type { MetadataRoute } from "next";
import { siteUrl } from "~/server/meta";
import { api } from "~/trpc/server";

export const dynamic = "force-dynamic";

/** The public page plus every public booking link. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  if (!base) return [];
  const p = await api.public.profile();
  const url = (path: string) => new URL(path, base).toString();
  return [
    { url: url("/"), changeFrequency: "weekly", priority: 1 },
    ...(p?.eventTypes ?? []).map((e) => ({
      url: url(`/${e.slug}`),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
