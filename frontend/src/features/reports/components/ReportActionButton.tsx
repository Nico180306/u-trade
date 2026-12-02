import { useState } from 'react'
import { useAuthModal } from '../../../app/authModalContext'
import { Button } from '../../../shared/components'
import { useCurrentUser } from '../../auth/hooks'
import type { ReportTargetType } from '../api/reports.types'
import { ReportModal } from './ReportModal'

interface ReportActionButtonProps {
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
  size?: 'md' | 'lg'
}

export function ReportActionButton({
  targetType,
  targetId,
  targetLabel,
  size = 'md',
}: ReportActionButtonProps) {
  const [open, setOpen] = useState(false)
  const userQuery = useCurrentUser()
  const { openAuthModal } = useAuthModal()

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
      <Button
        type="button"
        variant="secondary"
        size={size}
        disabled={userQuery.isPending}
        onClick={handleClick}
      >
        Reportar
      </Button>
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
