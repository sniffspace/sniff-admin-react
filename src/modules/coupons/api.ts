import { http } from '@/lib/http';
import type { ListResult } from '@/types';

export type CouponStatus = 'active' | 'inactive' | 'upcoming' | 'expired' | 'exhausted';
export interface Coupon {
  id: number; coupon: string; identity: 'masked' | 'revealed'; discount_liability: 1 | 2; coupen_type: 1 | 2; discount: number;
  start_date: string; end_date: string; no_of_coupen_use: number; no_of_coupen_use_user: number;
  allUser: 0 | 1; allSpace: 0 | 1; status: CouponStatus; enabled: boolean; totalused: number;
}
export interface CouponRecord extends Coupon { users: number[]; spaces: number[] }
export const maskedCoupon = (code: string, identity: Coupon['identity']) => identity === 'masked' ? code : code.length > 4 ? `•••• ${code.slice(-4)}` : '••••';
export interface CouponForm {
  coupon: string; discount_liability: 1 | 2; coupen_type: 1 | 2; discount: number;
  start_date: string; end_date: string; no_of_coupen_use: number; no_of_coupen_use_user: number;
  allUser: 0 | 1; allSpace: 0 | 1; users: number[]; spaces: number[]; status: 0 | 1;
}
export interface CouponOption { id: number; label: string; detail: string }
export const couponKeys = { all: ['coupons'] as const, list: (key: string) => ['coupons', 'list', key] as const, one: (id: number) => ['coupons', 'one', id] as const };
export const couponApi = {
  options: (kind: 'customers' | 'spaces', params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) => http.get<ListResult<CouponOption> & { notice?: string }>(`/coupons/options/${kind}`, { params, signal }),
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<Coupon>>('/coupons', { params, signal }),
  one: (id: number, signal?: AbortSignal) => http.get<CouponRecord>(`/coupons/${id}`, { signal }),
  create: (body: CouponForm) => http.post<{ id: number }>('/coupons', body),
  edit: (id: number, body: CouponForm) => http.put<{ id: number }>(`/coupons/${id}`, body),
  setStatus: (id: number, active: boolean) => http.patch<{ id: number; enabled: boolean }>(`/coupons/${id}/status`, { active }),
  remove: (id: number) => http.post<{ id: number }>(`/coupons/${id}/delete`, { confirm: 'DELETE' }),
};
