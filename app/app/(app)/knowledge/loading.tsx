// Knowledge's shape while it loads (the list of pages, then the open page), so nothing jumps when it lands.
export default function Loading() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="px-6 pt-6 pb-4"><div className="h-6 w-24 rounded bg-muted" /></div>
      <div className="flex items-start gap-6 px-6 max-md:flex-col max-md:items-stretch max-md:gap-3">
        <div className="w-48 shrink-0 space-y-2 max-md:hidden">
          {Array.from({ length: 12 }, (_, i) => <div key={i} className="h-6 rounded bg-muted" style={{ width: `${50 + ((i * 17) % 40)}%` }} />)}
        </div>
        <div className="min-w-0 flex-1 space-y-6 rounded-xl bg-surface-3 p-6 shadow-2 md:max-w-[53.75rem]">
          <div className="h-5 w-32 rounded bg-muted" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-3">
              <div className="h-4 w-28 rounded bg-muted" />
              <div className="h-3 rounded bg-muted" style={{ width: `${60 + ((i * 13) % 30)}%` }} />
              <div className="h-3 w-1/2 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
