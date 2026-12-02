import { apiRequest } from '../../../api/client'
import type { components } from '../../../api/schema'

export type ReportCategory = components['schemas']['ReportCategoryEnum']
export type ReportTargetType = components['schemas']['ReportTargetTypeEnum']
export type ReportCreateRequest = components['schemas']['ReportCreateRequest']
export type Report = components['schemas']['ReportCreated']

export function createReport(payload: ReportCreateRequest): Promise<Report> {
  return apiRequest<Report>('/reports/', {
    method: 'POST',
    body: payload,
  })
}
