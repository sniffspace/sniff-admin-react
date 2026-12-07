import { Badge } from '@/components/ui';
import { INCIDENT_TONE, statusLabel, type IncidentStatus } from './api';

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return <Badge tone={INCIDENT_TONE[status] ?? 'neutral'} dot>{statusLabel(status)}</Badge>;
}
