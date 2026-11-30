import { upperFirst } from '@/lib/format';
import { http } from '@/lib/http';
import type { ListResult } from '@/types';

export const statuses = ['new','reviewed','closed'] as const;
export type IncidentStatus = typeof statuses[number];
export const statusLabel = (value:string | null) => upperFirst(value) || 'New';
export interface Incident {id:number;reference:string;status:IncidentStatus;space_name:string;space_id:number;booking_number:string;incident_date:string | null;created_date:string | null;created_space_time?:string | null;user_id:number | null}
export interface IncidentDetail {
  report: Incident & {booking_id:number | null;guest_full_name?:string;guest_email?:string;guest_mobile?:string;health_consent_recorded_at?:string;declaration_agreed_recorded_at?:string};
  answers:{id:number;section_title:string;field_label:string;item_number:number|null;answer_text:string}[];
  files:{id:number;original_name:string;field_key:string;size_bytes:number}[];
  events:{id:number;action:string;createdAt:string;created_space_time?:string | null}[];revealed:boolean;
}
type Params = Record<string,string | number | string[]>;
export const incidents = {
  list:(params:Params,signal?:AbortSignal)=>http.get<ListResult<Incident>>('/incident-reports',{params,signal}),
  detail:(id:number,signal?:AbortSignal)=>http.get<IncidentDetail>('/incident-reports/'+id,{signal}),
  status:(id:number,status:IncidentStatus,previous:IncidentStatus)=>http.post('/incident-reports/'+id+'/status',{status,previous}),
  export:(params:Params)=>http.download('/incident-reports/export.csv',{params}),
  file:(id:number,file:number)=>http.download('/incident-reports/'+id+'/files/'+file),
};
