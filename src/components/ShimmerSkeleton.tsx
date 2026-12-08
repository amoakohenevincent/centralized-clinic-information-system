export function DashboardSkeleton({
  cards,
  kpiCount,
  rows = 4,
}: {
  cards?: number;
  kpiCount?: number;
  rows?: number;
}) {
  const cardCount = kpiCount ?? cards ?? 4;
  const gridColsClass =
    cardCount === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4';

  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workspace data">
      <div className="space-y-2">
        <div className="h-7 w-64 rounded-md shimmer-block" />
        <div className="h-4 w-96 max-w-full rounded-md shimmer-block" />
      </div>

      <div className={`grid ${gridColsClass} gap-4`}>
        {Array.from({ length: cardCount }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3"
          >
            <div className="h-3.5 w-24 rounded shimmer-block" />
            <div className="h-8 w-16 rounded shimmer-block" />
            <div className="h-3 w-32 rounded shimmer-block" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#191919]/10 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3.5">
        <div className="h-5 w-48 rounded shimmer-block" />
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="grid grid-cols-4 gap-4 py-2 border-t border-[#191919]/5 dark:border-stone-800">
            <div className="h-4 rounded shimmer-block" />
            <div className="h-4 rounded shimmer-block" />
            <div className="h-4 rounded shimmer-block" />
            <div className="h-4 rounded shimmer-block" />
          </div>
        ))}
      </div>
    </div>
  );
}
