/**
 * Liber brand marks, drawn inline so they follow light/dark mode.
 * Same geometry as public/logo.svg (wordmark) and public/icon.svg (app icon):
 * the L is a pencil tilted 30°, drawing the purple base stroke.
 */

const PENCIL_TIP = "M0 0Q-2.5 -5 -3 -6L-13.3 -36H13.3L3 -6Q2.5 -5 0 0Z";
const LETTERS =
  "M174.60 0.00L149.00 0.00L149.00 -106.80L174.60 -106.80L174.60 0.00M175.20 -121.00L148.60 -121.00L148.60 -143.80L175.20 -143.80L175.20 -121.00M257.00 2.40L257.00 2.40Q245.80 2.40 237.40 -2.40Q229.00 -7.20 224.60 -15.80L224.60 -15.80L224.00 0.00L199.60 0.00L199.60 -142.00L225.20 -142.00L225.20 -91.60Q229.40 -98.80 237.70 -104.00Q246.00 -109.20 257.00 -109.20L257.00 -109.20Q270.80 -109.20 280.90 -102.30Q291.00 -95.40 296.50 -82.90Q302.00 -70.40 302.00 -53.40L302.00 -53.40Q302.00 -36.40 296.50 -23.90Q291.00 -11.40 280.90 -4.50Q270.80 2.40 257.00 2.40M251.20 -18.40L251.20 -18.40Q262.20 -18.40 268.80 -27.70Q275.40 -37.00 275.40 -53.40L275.40 -53.40Q275.40 -70.00 268.90 -79.20Q262.40 -88.40 251.40 -88.40L251.40 -88.40Q239.00 -88.40 232.10 -79.20Q225.20 -70.00 225.20 -53.40L225.20 -53.40Q225.20 -37.00 232.10 -27.70Q239.00 -18.40 251.20 -18.40M368.00 2.40L368.00 2.40Q352.00 2.40 340.20 -4.50Q328.40 -11.40 322.00 -24.00Q315.60 -36.60 315.60 -53.40L315.60 -53.40Q315.60 -70.20 322.00 -82.80Q328.40 -95.40 340.10 -102.30Q351.80 -109.20 367.40 -109.20L367.40 -109.20Q382.60 -109.20 394.00 -102.40Q405.40 -95.60 411.70 -82.80Q418.00 -70.00 418.00 -52.00L418.00 -52.00L418.00 -46.20L342.20 -46.20Q342.80 -32.20 349.80 -25.10Q356.80 -18.00 368.20 -18.00L368.20 -18.00Q385.60 -18.00 390.40 -32.80L390.40 -32.80L416.60 -31.20Q412.20 -15.60 399.30 -6.60Q386.40 2.40 368.00 2.40M342.20 -63.40L342.20 -63.40L391.60 -63.40Q390.60 -76.40 384.10 -82.70Q377.60 -89.00 367.40 -89.00L367.40 -89.00Q357.00 -89.00 350.40 -82.40Q343.80 -75.80 342.20 -63.40M463.60 0.00L438.00 0.00L438.00 -106.80L462.00 -106.80L462.60 -86.00Q465.80 -96.80 472.00 -101.80Q478.20 -106.80 488.20 -106.80L488.20 -106.80L498.00 -106.80L498.00 -84.80L488.00 -84.80Q475.80 -84.80 469.70 -79.30Q463.60 -73.80 463.60 -61.60L463.60 -61.60L463.60 0.00";

function Pencil({ className }: { className?: string }) {
  return (
    <g transform="translate(24 -25) rotate(30)" className={className}>
      <path d={PENCIL_TIP} fill="currentColor" />
      <rect x="-13.3" y="-135.1" width="26.6" height="91.1" rx="5" fill="currentColor" />
    </g>
  );
}

/** "Liber" with the pencil L. Size it by height; the width follows. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="-24 -170 553.8 196" className={className} role="img" aria-label="Liber">
      <Pencil className="text-neutral-900 dark:text-neutral-50" />
      <path d="M24 -9H104" strokeWidth="18" strokeLinecap="round" className="stroke-[#5b5bd6] dark:stroke-[#7c7cf0]" />
      <path d={LETTERS} className="fill-neutral-900 dark:fill-neutral-50" />
    </svg>
  );
}

/** Square app icon: the pencil and its line on a dark tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden>
      <rect width="512" height="512" rx="128" className="fill-neutral-900 dark:fill-neutral-800" />
      <g transform="translate(256 256) scale(2) translate(-62 76)">
        <Pencil className="text-neutral-50" />
        <path d="M24 -9H104" stroke="#7c7cf0" strokeWidth="18" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export const LIBER_REPO = "https://github.com/JosTheDude/liber";

/** Small "Booked with Liber" credit for page footers. */
export function MadeWithLiber({ label = "Booked with", className }: { label?: string; className?: string }) {
  return (
    <a
      href={LIBER_REPO}
      target="_blank"
      rel="noreferrer"
      className={[
        "focus-ring group inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-neutral-400 transition-colors duration-200 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span>{label}</span>
      <Wordmark className="h-3 opacity-60 grayscale transition-[opacity,filter] duration-200 group-hover:opacity-100 group-hover:grayscale-0" />
    </a>
  );
}
