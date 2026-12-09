import { useState } from 'react'
import { useAuthModal } from '../../../app/authModalContext'
import type { ReportTargetType } from '../api/reportsApi'
import { Button } from '../../../shared/components'
import { useCurrentUser } from '../../auth/hooks'
import { isOwnReportTarget } from '../utils'
import { ReportModal } from './ReportModal'

export interface ReportActionButtonProps {
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
  targetOwnerId?: string | number | null
  targetSellerProfileId?: string | number | null
  isOwnContent?: boolean
  size?: 'md' | 'lg'
  appearance?: 'button' | 'link'
}

export function ReportActionButton({
  targetType,
  targetId,
  targetLabel,
  targetOwnerId,
  targetSellerProfileId,
  isOwnContent,
  size = 'md',
  appearance = 'button',
}: ReportActionButtonProps) {
  const [open, setOpen] = useState(false)
  const userQuery = useCurrentUser()
  const { openAuthModal } = useAuthModal()

  const currentUser = userQuery.data
  if (
    isOwnReportTarget({
      isOwnContent,
      targetOwnerId,
      targetSellerProfileId,
      currentUserId: currentUser?.id,
      currentUserSellerProfileId: currentUser?.seller_profile_id,
    })
  ) {
    return null
  }

  function handleClick() {
    if (userQuery.isPending) return
    if (!userQuery.data) {
      openAuthModal('login')
      return
    }
    setOpen(true)
  }

  return (
    <>
      {appearance === 'link' ? (
        <p className="text-[13px] text-ink-500">
          ¿Algún problema con {targetLabel}?{' '}
          <button
            type="button"
            disabled={userQuery.isPending}
            onClick={handleClick}
            className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-ink-700 underline underline-offset-4 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Reportar
          </button>
        </p>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size={size}
          disabled={userQuery.isPending}
          onClick={handleClick}
        >
          Reportar
        </Button>
      )}
      {open && (
        <ReportModal
          open
          onClose={() => setOpen(false)}
          targetType={targetType}
          targetId={targetId}
          targetLabel={targetLabel}
        />
      )}
    </>
  )
}
