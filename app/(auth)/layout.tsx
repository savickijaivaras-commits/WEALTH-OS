export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-12">
      <p className="mb-10 text-lg font-semibold tracking-tight">Wealth OS</p>
      {children}
    </main>
  );
}
