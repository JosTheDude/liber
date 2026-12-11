import { Globe, Mail } from "lucide-react";
import {
  siBehance,
  siBluesky,
  siCodeberg,
  siDiscord,
  siDribbble,
  siFacebook,
  siGithub,
  siGitlab,
  siHackclub,
  siInstagram,
  siMastodon,
  siMedium,
  siReddit,
  siSignal,
  siSpotify,
  siSubstack,
  siTelegram,
  siThreads,
  siTiktok,
  siTwitch,
  siWhatsapp,
  siX,
  siYoutube,
} from "simple-icons";
import { cn } from "~/lib/utils";

/** Slack's mark (no longer in Simple Icons). */
export const SLACK_PATH =
  "M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zM6.313 15.165a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zM8.834 6.313a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zM17.688 8.834a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.165 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zM15.165 17.688a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z";

export function SlackIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-4", className)} fill="currentColor" aria-hidden>
      <path d={SLACK_PATH} />
    </svg>
  );
}

type Brand = { label: string; path?: string; hosts: string[] };

const BRANDS: Brand[] = [
  { label: "GitHub", path: siGithub.path, hosts: ["github.com"] },
  { label: "X", path: siX.path, hosts: ["x.com", "twitter.com"] },
  { label: "LinkedIn", hosts: ["linkedin.com"] },
  { label: "Instagram", path: siInstagram.path, hosts: ["instagram.com"] },
  { label: "Bluesky", path: siBluesky.path, hosts: ["bsky.app"] },
  { label: "Threads", path: siThreads.path, hosts: ["threads.net", "threads.com"] },
  { label: "YouTube", path: siYoutube.path, hosts: ["youtube.com", "youtu.be"] },
  { label: "TikTok", path: siTiktok.path, hosts: ["tiktok.com"] },
  { label: "Twitch", path: siTwitch.path, hosts: ["twitch.tv"] },
  { label: "Discord", path: siDiscord.path, hosts: ["discord.gg", "discord.com"] },
  { label: "Hack Club", path: siHackclub.path, hosts: ["hackclub.com"] },
  { label: "Slack", path: SLACK_PATH, hosts: ["slack.com"] },
  { label: "GitLab", path: siGitlab.path, hosts: ["gitlab.com"] },
  { label: "Codeberg", path: siCodeberg.path, hosts: ["codeberg.org"] },
  { label: "Dribbble", path: siDribbble.path, hosts: ["dribbble.com"] },
  { label: "Behance", path: siBehance.path, hosts: ["behance.net"] },
  { label: "Medium", path: siMedium.path, hosts: ["medium.com"] },
  { label: "Substack", path: siSubstack.path, hosts: ["substack.com"] },
  { label: "Reddit", path: siReddit.path, hosts: ["reddit.com"] },
  { label: "Facebook", path: siFacebook.path, hosts: ["facebook.com", "fb.com"] },
  { label: "Spotify", path: siSpotify.path, hosts: ["spotify.com"] },
  { label: "Telegram", path: siTelegram.path, hosts: ["t.me", "telegram.me"] },
  { label: "Signal", path: siSignal.path, hosts: ["signal.me"] },
  { label: "WhatsApp", path: siWhatsapp.path, hosts: ["wa.me", "whatsapp.com"] },
];

const MASTODON = { label: "Mastodon", path: siMastodon.path };

export type Social = {
  url: string;
  label: string;
  detail: string;
  path?: string;
  kind: "brand" | "linkedin" | "email" | "web";
};

/** Work out which service a link points to, for its icon and label. */
export function describeSocial(url: string): Social {
  if (url.startsWith("mailto:")) return { url, label: "Email", detail: url.slice(7), kind: "email" };
  let host = "";
  let pathname = "";
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, "").toLowerCase();
    pathname = u.pathname.replace(/\/+$/, "");
  } catch {
    return { url, label: "Website", detail: url, kind: "web" };
  }
  const detail = `${host}${pathname}`;
  const brand = BRANDS.find((b) => b.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  if (brand?.label === "LinkedIn") return { url, label: "LinkedIn", detail, kind: "linkedin" };
  if (brand) return { url, label: brand.label, detail, path: brand.path, kind: "brand" };
  // Mastodon lives on many servers; profile URLs look like /@name.
  if (/^\/@[\w.]+$/.test(pathname) && !host.includes("medium")) return { url, ...MASTODON, detail, kind: "brand" };
  return { url, label: "Website", detail, kind: "web" };
}

export function SocialIcon({ social, className }: { social: Social; className?: string }) {
  const cls = cn("size-4", className);
  if (social.kind === "email") return <Mail className={cls} aria-hidden />;
  if (social.kind === "web") return <Globe className={cls} aria-hidden />;
  if (social.kind === "linkedin") {
    return (
      <svg viewBox="0 0 24 24" className={cls} fill="currentColor" aria-hidden>
        <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={cls} fill="currentColor" aria-hidden>
      <path d={social.path} />
    </svg>
  );
}

/** Row of round icon links, for the public page. */
export function SocialLinks({ urls, className }: { urls: string[]; className?: string }) {
  if (!urls.length) return null;
  return (
    <ul className={cn("flex flex-wrap items-center justify-center gap-1.5", className)}>
      {urls.map((url) => {
        const s = describeSocial(url);
        return (
          <li key={url}>
            <a
              href={url}
              target={s.kind === "email" ? undefined : "_blank"}
              rel="noreferrer me"
              title={`${s.label} · ${s.detail}`}
              aria-label={`${s.label}: ${s.detail}`}
              className="focus-ring grid size-9 place-items-center rounded-full text-neutral-500 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <SocialIcon social={s} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
