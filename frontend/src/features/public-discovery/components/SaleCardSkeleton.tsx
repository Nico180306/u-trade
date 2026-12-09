import { Skeleton } from '../../../shared/components'

/** Misma forma que SaleCard: foto 16:10 y tres líneas. */
export function SaleCardSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-3xl bg-surface p-2 shadow-soft">
      <Skeleton className="aspect-[16/10] w-full rounded-2xl" />
      <div className="space-y-2.5 px-2 pt-3 pb-2">
        <div className="flex items-start justify-between gap-4">
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-9 w-16" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-6 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  )
}
