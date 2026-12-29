// Analytics' shape while it loads (the totals, then its cards), so nothing jumps when the page lands.
const Bars = ({ rows }: { rows: number }) => (
  <div className="space-y-5">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="space-y-2">
        <div className="h-3 rounded bg-muted" style={{ width: `${45 + ((i * 17) % 40)}%` }} />
        <div className="h-1.5 rounded-full bg-muted" />
      </div>
    ))}
  </div>
);
const Card = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <div className={`min-w-0 rounded-xl bg-surface-3 p-5 shadow-2 ${className ?? ""}`}>
    <div className="mb-5 h-4 w-32 rounded bg-muted" />
    {children}
  </div>
);

export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="px-6 pt-6 pb-4"><div className="h-5 w-24 rounded-md bg-muted" /></div>
      <div className="space-y-6 px-6 pb-12">
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              {[72, 48, 56, 44].map((w) => <div key={w} className="space-y-2 px-3 py-2.5"><div className="h-3 rounded bg-muted" style={{ width: w }} /><div className="h-6 w-16 rounded bg-muted" /></div>)}
            </div>
            <div className="mt-5 flex h-56 items-end justify-around border-b border-hairline">
              {[44, 96, 50, 46].map((h) => <div key={h} className="w-1/5 rounded-t-[4px] bg-muted" style={{ height: `${h}%` }} />)}
            </div>
          </Card>
          <Card><Bars rows={6} /></Card>
        </div>
        <Card><span /></Card>
        <div className="grid gap-6 xl:grid-cols-3">
          <Card><Bars rows={6} /></Card>
          <Card><Bars rows={6} /></Card>
          <Card><Bars rows={6} /></Card>
        </div>
      </div>
    </div>
  );
}
