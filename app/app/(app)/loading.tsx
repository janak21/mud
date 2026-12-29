// Shown at once when any view opens, until its data arrives. Same shape as a table page (the title row, then the tray with
// its search, rows and status bar), so nothing jumps when the page lands.
export default function Loading() {
  return (
    <div className="flex min-h-0 flex-1 animate-pulse flex-col" aria-busy="true" aria-label="Loading">
      <div className="flex h-11 shrink-0 items-center gap-2 px-3">
        <div className="h-4 w-56 rounded-md bg-muted" />
        <div className="ml-auto flex gap-2">{[84, 72].map((w) => <div key={w} className="h-7 rounded-lg bg-muted" style={{ width: w }} />)}</div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-surface-2 px-1">
        <div className="h-10 shrink-0" />
        <div className="min-h-0 flex-1 overflow-hidden rounded-[9px] bg-surface-3 shadow-1">
          {Array.from({ length: 14 }, (_, i) => (
            <div key={i} className="flex h-10 items-center gap-6 border-b border-hairline px-6">
              <div className="h-3 w-36 rounded bg-muted" /><div className="h-4 w-5 rounded bg-muted" /><div className="h-4 w-24 rounded bg-muted" />
              <div className="h-3 rounded bg-muted" style={{ width: `${18 + ((i * 37) % 30)}%` }} />
            </div>
          ))}
        </div>
        <div className="h-9 shrink-0" />
      </div>
    </div>
  );
}
