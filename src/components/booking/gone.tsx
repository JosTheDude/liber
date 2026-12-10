export function Gone({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-[calc(100dvh-3.5rem)] place-items-center px-6 text-center">
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-neutral-500">{body}</p>
      </div>
    </main>
  );
}
