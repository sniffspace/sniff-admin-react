import { BuilderLoading } from './BuilderLoading';
import { useId, useState } from 'react';
import { Layers2, Monitor, Smartphone, Tablet } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui';
import { builderApi } from './api';
import type { Layer } from './layers';
import { choiceLabel, settingApplies, settingLabel } from './styleLabels';
import fields from './EditorFields.module.css';
import styles from './Inspector.module.css';

const devices = ['phone', 'tablet', 'desktop'] as const;
type Device = typeof devices[number] | 'all';
const labels: Record<Device, string> = { all: 'All devices', phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };
const icons = { all: Layers2, phone: Smartphone, tablet: Tablet, desktop: Monitor };

/** Changes one device's value while retaining settings already in use on the other devices. */
function withDeviceValue(current: unknown, device: Device, value: string) {
  if (device === 'all') return value || undefined;
  const map: Record<string, unknown> = typeof current === 'string' ? Object.fromEntries(devices.map((d) => [d, current]))
    : current && typeof current === 'object' ? { ...current } : {};
  if (value) map[device] = value;
  else delete map[device];
  return Object.keys(map).length ? map : undefined;
}

export type AppearanceTab = 'layout' | 'style' | 'advanced';
/** The settings of each tab, in the groups and the order the panel shows them. */
const GROUPS: Record<'layout' | 'style', readonly (readonly [name: string, keys: readonly string[]])[]> = {
  layout: [['Size and position', ['width', 'height', 'align', 'gap']], ['Space around', ['spacing_top', 'spacing_bottom', 'spacing_left', 'spacing_right']]],
  style: [['Text', ['colour', 'text_size', 'text_weight', 'font_style']], ['Box', ['background', 'radius', 'shadow']], ['Picture', ['picture_shape', 'picture_fit']]],
};
const GROUPED = new Set(Object.values(GROUPS).flat().flatMap(([, keys]) => keys));

/**
 * Edits approved theme values, responsive overrides and the visibility of a selected layer.
 *
 * @param props - The layer, what a change calls, and the tab to show (all of them, folded, when none is named).
 * @returns The controls.
 */
export function LayerAppearance({ layer, change, tab }: { layer: Layer; change: (layer: Layer) => void; tab?: AppearanceTab }) {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>('all');
  const choice = useId();
  const tokens = useQuery({ queryKey: ['builder-styles'], queryFn: ({ signal }) => builderApi.styles(signal), enabled: tab ? tab !== 'advanced' : open, staleTime: 300000 });
  const hidden = Array.isArray(layer.advanced?.hide_on) ? layer.advanced.hide_on : [];
  const offered = Object.keys(tokens.data ?? {}).filter(key => settingApplies(layer.type, key));
  const shownGroups = (tab === 'layout' || tab === 'style' ? GROUPS[tab] : [...GROUPS.layout, ...GROUPS.style])
    .map(([name, keys]) => [name, keys.filter(key => offered.includes(key))] as const);
  // A setting a newer server adds is offered under Style until this admin learns its place.
  const extra = tab === 'layout' ? [] : offered.filter(key => !GROUPED.has(key));
  const groups = [...shownGroups, ['More', extra] as const].filter(([, keys]) => keys.length > 0);
  const setting = (key: string) => {
    const options = tokens.data?.[key] ?? [];
    const current = layer.style?.[key];
    const chosen = typeof current === 'string' ? current : device !== 'all' && current && typeof current === 'object' ? (current as Record<string, unknown>)[device] : '';
    const hasOverrides = device === 'all' && current !== null && typeof current === 'object';
    const selected = key === 'align' && chosen === 'center' ? 'centre' : chosen;
    const selectedValue = typeof selected === 'string' ? selected : '';
    return <label key={key} className={fields.field}>{settingLabel(key)}
      <select value={hasOverrides ? '$devices' : selectedValue} onChange={(e) => {
        const style = { ...layer.style };
        const next = withDeviceValue(current, device, e.target.value);
        if (next === undefined) delete style[key]; else style[key] = next;
        change({ ...layer, style });
      }}>
        {hasOverrides && <option value="$devices" disabled>Device settings</option>}
        <option value="">Default</option>
        {selectedValue && !options.includes(selectedValue) && <option value={selectedValue} disabled>Unavailable ({selectedValue})</option>}
        {options.map((token) => <option key={token} value={token}>{choiceLabel(key, token)}</option>)}
      </select>
    </label>;
  };
  const controls = <div className={`${styles.styles} ${fields.fields}`}>
    {tab !== 'advanced' && <>
      <fieldset className={styles.styleFor}>
        <legend>Style for</legend>
        {(['all', ...devices] as const).map((d) => {
          const Icon = icons[d];
          return <label key={d} title={labels[d]}>
            <input type="radio" className="visually-hidden" name={choice} value={d} checked={device === d} onChange={() => setDevice(d)} />
            <Icon size={16} aria-hidden="true" /><span>{d === 'all' ? 'All' : labels[d]}</span>
          </label>;
        })}
      </fieldset>
      <p className={styles.note}>Default keeps the look this block has on the site. {device === 'all' ? 'Choose a device to give it its own value there.' : 'A value here applies on a ' + labels[device].toLowerCase() + ' only.'}</p>
      {tokens.isPending && <BuilderLoading label="Loading styles…" />}
      {tokens.error && <p role="alert">{tokens.error.message} <Button size="sm" onClick={() => void tokens.refetch()}>Try again</Button></p>}
      {groups.map(([name, keys]) => <fieldset key={name} className={styles.group}><legend>{name}</legend>{keys.map(setting)}</fieldset>)}
      {tokens.isSuccess && !groups.length && <p>This block has no {tab === 'layout' ? 'layout' : 'style'} settings.</p>}
    </>}
    {(!tab || tab === 'advanced') && <>
      <label className={fields.field}>Who can see this block
        <select value={String(layer.advanced?.show_to ?? 'everyone')} onChange={(e) => change({ ...layer, advanced: { ...layer.advanced, show_to: e.target.value } })}>
          <option value="everyone">Everyone</option><option value="signed_in">Signed-in visitors</option><option value="signed_out">Signed-out visitors</option>
        </select>
      </label>
      <fieldset className={styles.group}>
        <legend>Hide on</legend>
        <div className={styles.devices}>{devices.map((d) => <label key={d}>
          <input type="checkbox" checked={hidden.includes(d)} onChange={(e) => change({ ...layer, advanced: { ...layer.advanced, hide_on: e.target.checked ? [...hidden, d] : hidden.filter((old) => old !== d) } })} />{labels[d]}
        </label>)}</div>
      </fieldset>
    </>}
  </div>;
  if (tab) return controls;
  return <details className={styles.closed} onToggle={e => setOpen(e.currentTarget.open)}><summary>Appearance and visibility</summary>{open && controls}</details>;
}
