import { Skeleton } from '../../../shared/components'

/** Misma forma que OrderCard: cabecera, productos, bloque del código, dos filas y pie. */
export function OrderCardSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-3xl bg-surface p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <Skeleton className="h-7 w-7 rounded-full" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-3.5 w-1/3" />
        </div>
        <Skeleton className="h-7 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-3 h-4 w-4/5" />
      <Skeleton className="mt-4 h-[88px] w-full rounded-2xl" />
      <div className="mt-4 space-y-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-3/5" />
      </div>
      <div className="mt-4 flex items-end justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-6 w-20" />
        </div>
        <Skeleton className="h-11 w-32 rounded-2xl" />
      </div>
    </div>
  )
}
