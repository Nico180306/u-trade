import { apiRequest } from '../../../api/client'
import type { Report, ReportCreateRequest } from './reports.types'

export function createReport(payload: ReportCreateRequest): Promise<Report> {
  return apiRequest<Report>('/reports/', {
    method: 'POST',
    body: payload,
  })
}
