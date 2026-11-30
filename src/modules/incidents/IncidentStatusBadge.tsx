import { Badge } from '@/components/ui';
import type { BadgeTone } from '@/types';
import { statusLabel, type IncidentStatus } from './api';

const tones: Record<IncidentStatus, BadgeTone> = { new: 'warning', reviewed: 'info', closed: 'success' };

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return <Badge tone={tones[status] ?? 'neutral'} dot>{statusLabel(status)}</Badge>;
}
