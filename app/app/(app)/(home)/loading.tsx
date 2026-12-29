// Home's shape while it loads (the sheet under the banner, the search, the suggestions, the list), so nothing jumps when the page lands.
export default function Loading() {
  return (
    <div className="flex flex-1 animate-pulse flex-col" aria-busy="true" aria-label="Loading">
      <div className="flex h-[18.75rem] shrink-0 flex-col items-center gap-3 px-6 pt-14 max-md:h-72 max-md:pt-8">
        <div className="h-4 w-40 rounded bg-muted" />
        <div className="h-8 w-96 max-w-full rounded-md bg-muted" />
      </div>
      <div className="relative -mt-16 flex-1 rounded-t-[1.75rem] bg-card px-6 pb-10 shadow-1 max-md:px-3">
        <div className="mx-auto -mt-10 h-[4.25rem] max-w-[43.75rem] rounded-2xl bg-surface-2 shadow-5" />
        <div className="mx-auto mt-6 max-w-5xl">
          <div className="mb-3 h-3.5 w-24 rounded bg-muted" />
          <div className="h-36 rounded-xl bg-muted max-lg:h-72" />
          <div className="mt-8 mb-3 h-3.5 w-36 rounded bg-muted" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex h-12 items-center border-b border-hairline px-2">
              <div className="h-4 rounded bg-muted" style={{ width: 150 + ((i * 53) % 90) }} />
              <div className="ml-auto h-5 w-16 rounded-md bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
