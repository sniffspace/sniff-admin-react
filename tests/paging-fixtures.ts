import { createRequire } from 'node:module';
import type { ServerPagination } from '@/types';
const backend = createRequire(import.meta.url)('../../node-admin/src/helpers/pagination.helper');
export const calendarView = createRequire(import.meta.url)('../../node-admin/src/modules/spaces/calendar/calendar.presentation');
export const paging = (page: number, per_page: number, total: number, rowCount: number): ServerPagination =>
  backend.paginationView({ page, per_page, total, rowCount });
