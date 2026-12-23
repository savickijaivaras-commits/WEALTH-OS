export default function Loading() {
  return (
    <div role="status" aria-label="Įkeliama" className="space-y-4 motion-safe:animate-pulse">
      <div className="h-8 w-48 rounded-md bg-muted" />
      <div className="h-72 rounded-xl bg-muted" />
      <div className="h-40 rounded-xl bg-muted" />
    </div>
  );
}
