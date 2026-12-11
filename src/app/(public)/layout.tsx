import type { Metadata } from "next";
import { MadeWithLiber } from "~/components/brand";
import { OG_IMAGE, siteUrl } from "~/server/meta";

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: siteUrl(),
    openGraph: { type: "website", images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", images: [OG_IMAGE.url] },
  };
}

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh pb-14">
      {children}
      <footer className="absolute inset-x-0 bottom-4 flex justify-center">
        <MadeWithLiber />
      </footer>
    </div>
  );
}
