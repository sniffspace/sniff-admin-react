import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { builderApi } from './api';
import type { Layer } from './layers';
import styles from './Builder.module.css';

const devices = ['phone', 'tablet', 'desktop'] as const;
type Device = typeof devices[number] | 'all';
const labels: Record<Device, string> = { all: 'All devices', phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };
const words = (text: string) => text.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Changes one device's value while retaining settings already in use on the other devices. */
function withDeviceValue(current: unknown, device: Device, value: string) {
  if (device === 'all') return value || undefined;
  const map: Record<string, unknown> = typeof current === 'string' ? Object.fromEntries(devices.map((d) => [d, current]))
    : current && typeof current === 'object' ? { ...current } : {};
  if (value) map[device] = value;
  else delete map[device];
  return Object.keys(map).length ? map : undefined;
}

/** Edits approved theme values, responsive overrides and the visibility of a selected layer. */
export type AppearanceTab='layout'|'style'|'advanced';
const layoutKeys=new Set(['width','height','align','gap','spacing_top','spacing_right','spacing_bottom','spacing_left']);
export function LayerAppearance({ layer, change, tab }: { layer: Layer; change: (layer: Layer) => void;tab?:AppearanceTab }) {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>('all');
  const tokens = useQuery({ queryKey: ['builder-styles'], queryFn: ({ signal }) => builderApi.styles(signal), enabled: tab ? tab!=='advanced' : open, staleTime: 300000 });
  const hidden = Array.isArray(layer.advanced?.hide_on) ? layer.advanced.hide_on : [];
  const controls=<div className={styles.form}>{tab!=='advanced'&&<><label>Style for<select value={device} onChange={(e) => setDevice(e.target.value as Device)}>
      {(['all', ...devices] as const).map((d) => <option key={d} value={d}>{labels[d]}</option>)}</select></label>
      {tokens.isPending && <p role="status">Loading styles…</p>}
      {tokens.error && <p role="alert">{tokens.error.message} <button type="button" onClick={() => void tokens.refetch()}>Try again</button></p>}
      {Object.entries(tokens.data ?? {}).filter(([key])=>!tab || (tab==='layout'?layoutKeys.has(key):!layoutKeys.has(key) && (!key.startsWith('picture_')||layer.type==='picture'))).map(([key, options]) => {
        const current = layer.style?.[key];
        const chosen = typeof current === 'string' ? current : device !== 'all' && current && typeof current === 'object' ? (current as Record<string, unknown>)[device] : '';
        const hasOverrides = device === 'all' && current !== null && typeof current === 'object';
        const selected = key === 'align' && chosen === 'center' ? 'centre' : chosen;
        const selectedValue = typeof selected === 'string' ? selected : '';
        return <label key={key}>{words(key)}<select value={hasOverrides ? '$devices' : selectedValue} onChange={(e) => {
          const style = { ...layer.style };
          const next = withDeviceValue(current, device, e.target.value);
          if (next === undefined) delete style[key]; else style[key] = next;
          change({ ...layer, style });
        }}>{hasOverrides && <option value="$devices" disabled>Device settings</option>}
          <option value="">Default</option>
          {selectedValue && !options.includes(selectedValue) && <option value={selectedValue} disabled>Unavailable ({selectedValue})</option>}
          {options.map((token) => <option key={token} value={token}>{words(token)}</option>)}</select></label>;
      })}
      </>}{(!tab||tab==='advanced')&&<><label>Who can see this block<select value={String(layer.advanced?.show_to ?? 'everyone')} onChange={(e) => change({ ...layer, advanced: { ...layer.advanced, show_to: e.target.value } })}>
        <option value="everyone">Everyone</option><option value="signed_in">Signed-in visitors</option><option value="signed_out">Signed-out visitors</option>
      </select></label>
      <fieldset><legend>Hide on</legend>{devices.map((d) => <label key={d} className={styles.check}><input type="checkbox" checked={hidden.includes(d)} onChange={(e) => change({ ...layer, advanced: { ...layer.advanced, hide_on: e.target.checked ? [...hidden, d] : hidden.filter((old) => old !== d) } })} />{labels[d]}</label>)}</fieldset>
    </>}</div>;
  if(tab)return controls;
  return <details className={styles.item} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Appearance and visibility</summary>{open&&controls}</details>;
}
