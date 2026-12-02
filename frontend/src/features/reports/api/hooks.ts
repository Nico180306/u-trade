import { useMutation } from '@tanstack/react-query'
import { createReport } from './reportsApi'
import type { ReportCreateRequest } from './reports.types'

export function useCreateReport() {
  return useMutation({
    mutationFn: (payload: ReportCreateRequest) => createReport(payload),
  })
}
