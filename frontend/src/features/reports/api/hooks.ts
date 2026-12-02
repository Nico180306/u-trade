import { useMutation } from '@tanstack/react-query'
import { createReport, type ReportCreateRequest } from './reportsApi'

export function useCreateReport() {
  return useMutation({
    mutationFn: (payload: ReportCreateRequest) => createReport(payload),
  })
}
