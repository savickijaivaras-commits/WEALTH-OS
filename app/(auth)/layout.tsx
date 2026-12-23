export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-12">
      <p className="mb-6 text-lg font-bold">WEALTH OS</p>
      <div className="glass rounded-xl p-6">{children}</div>
    </main>
  );
}
