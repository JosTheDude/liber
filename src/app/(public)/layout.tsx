import { MadeWithLiber } from "~/components/brand";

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
