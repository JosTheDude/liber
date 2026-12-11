import { ArrowUpRight, Clock, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "~/components/kit";
import { plainText, RichText } from "~/components/rich-text";
import { SocialLinks } from "~/components/socials";
import { fmtDuration } from "~/lib/format";
import { pageMeta } from "~/server/meta";
import { api } from "~/trpc/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const p = await api.public.profile();
  if (!p) return { robots: { index: false } };
  const links = p.eventTypes.map((e) => e.title);
  return pageMeta({
    title: `Book time with ${p.name}`,
    description: p.bio
      ? plainText(p.bio).slice(0, 200)
      : `Pick a time to meet ${p.name}${links.length ? `: ${links.slice(0, 3).join(", ")}` : ""}.`,
    path: "/",
    siteName: `Book time with ${p.name}`,
  });
}

export default async function Home() {
  const p = await api.public.profile();
  if (!p) {
    return (
      <main className="grid min-h-[calc(100dvh-3.5rem)] place-items-center px-6 text-center">
        <div>
          <p className="font-medium">Liber isn't set up yet.</p>
          <p className="mt-1 text-sm text-neutral-500">
            The owner can{" "}
            <Link className="underline underline-offset-4" href="/login">
              sign in
            </Link>{" "}
            to finish setting it up.
          </p>
        </div>
      </main>
    );
  }
  return (
    <main
      style={{ "--accent": p.accent } as React.CSSProperties}
      className="mx-auto w-full max-w-xl px-4 py-14 sm:py-24"
    >
      <header className="flex flex-col items-center text-center">
        <Avatar src={p.avatarUrl} name={p.name} size={72} />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">{p.name}</h1>
        {p.bio ? (
          <RichText
            text={p.bio}
            className="mt-2 max-w-md text-[15px] leading-relaxed text-neutral-600 text-balance dark:text-neutral-400"
          />
        ) : null}
        <SocialLinks urls={p.socials} className="mt-4" />
      </header>

      <ul className="mt-10 space-y-3">
        {p.eventTypes.map((et, i) => (
          <li key={et.id} className="animate-in" style={{ animationDelay: `${i * 40}ms` }}>
            <Link
              href={`/${et.slug}`}
              className="group surface focus-ring relative flex items-center gap-4 p-4 transition-[transform,border-color,box-shadow] duration-200 ease-out-soft hover:-translate-y-px hover:border-neutral-300 sm:p-5 dark:hover:border-neutral-700"
            >
              <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: et.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{et.title}</p>
                {et.description ? (
                  <p className="mt-0.5 line-clamp-1 text-sm text-neutral-500">{plainText(et.description)}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" />
                    {et.durations.map(fmtDuration).join(" / ")}
                  </span>
                  {et.locations[0] ? (
                    <span className="inline-flex items-center gap-1">
                      <Video className="size-3.5" />
                      {et.locations[0].label}
                    </span>
                  ) : null}
                </div>
              </div>
              <ArrowUpRight className="size-4 shrink-0 text-neutral-300 transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-neutral-600 dark:text-neutral-600 dark:group-hover:text-neutral-300" />
            </Link>
          </li>
        ))}
        {p.eventTypes.length === 0 ? (
          <p className="text-center text-sm text-neutral-500">No public links right now.</p>
        ) : null}
      </ul>
    </main>
  );
}
