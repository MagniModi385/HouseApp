import { Card, Skeleton } from '../../ui'

/** The estimate screen before its numbers arrive: the same cards in the same places. */
export function EstimateSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-10 w-40" />
      </div>
      <Card>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:p-6 @2xl:grid-cols-[1.4fr_1fr_1fr_1fr] @2xl:gap-x-6">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className={n === 0 || n === 3 ? 'col-span-2 space-y-2 @2xl:col-span-1' : 'space-y-2'}>
              <Skeleton className="h-4 w-24" />
              <Skeleton className={n === 0 ? 'h-9 w-48' : 'h-7 w-28'} />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-64 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  )
}
