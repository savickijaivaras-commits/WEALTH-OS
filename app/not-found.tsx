import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Puslapis nerastas</h1>
        <Link href="/dashboard" className="mt-3 inline-block underline underline-offset-4">Grįžti į apžvalgą</Link>
      </div>
    </main>
  );
}
