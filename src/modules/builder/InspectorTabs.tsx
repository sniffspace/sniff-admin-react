import { useRef, useState, type ReactNode } from 'react';
import { LayoutGrid, Paintbrush, Settings2, Type } from 'lucide-react';
import { LayerAppearance, type AppearanceTab } from './LayerAppearance';
import { panelTypes } from './layerInsertion';
import { PanelFields } from './PanelFields';
import { SettingSwitch } from './SettingSwitch';
import type { Layer } from './layers';
import fields from './EditorFields.module.css';
import styles from './Inspector.module.css';

type Tab = 'content' | AppearanceTab;
const tabs = [
  ['content', 'Content', Type],
  ['layout', 'Layout', LayoutGrid],
  ['style', 'Style', Paintbrush],
  ['advanced', 'Advanced', Settings2],
] as const;
/** Shows the controls for one aspect of the selected layer while retaining the complete draft. */
export function InspectorTabs({
  layer,
  change,
  children,
  layout,
  initial = 'content',
  advanced = true,
  openLayer,
  addTo,
  titleChild,
  revision = 0,
}: {
  layer: Layer;
  change: (layer: Layer) => void;
  children: ReactNode;
  layout?: ReactNode;
  initial?: Tab;
  advanced?: boolean;
  /** Opens the settings of a block that sits inside this one. */
  openLayer?: (id: string) => void;
  /** Chooses a block to put beside the content of one tab or answer. */
  addTo?: (id: string) => void;
  titleChild?: string;
  /** Changes when the page was replaced by Undo or Redo, so controls that keep their own copy read it again. */
  revision?: number;
}) {
  const [tab, setTab] = useState<Tab>(initial);
  const previous = useRef<{ id: string; hidden: unknown[] } | null>(null);
  const hidden = Array.isArray(layer.advanced?.hide_on) ? layer.advanced.hide_on : [];
  const shown = !['phone', 'tablet', 'desktop'].every(device => hidden.includes(device));
  return (
    <div className={`${styles.inspector} ${fields.fields}`}>
      {advanced && (
        <SettingSwitch
          label="Show on page"
          on={shown}
          change={(on) => {
            if (!on) previous.current = { id: layer.id, hidden };
            const restore = previous.current?.id === layer.id ? previous.current.hidden : [];
            change({ ...layer, advanced: { ...layer.advanced, hide_on: on ? restore : ['phone', 'tablet', 'desktop'] } });
          }}
        />
      )}
      <div className={styles.tabs} role="group" aria-label="Settings categories">
        {tabs
          .filter(([value]) => advanced || value !== 'advanced')
          .map(([value, label, Icon]) => (
            <button key={value} aria-pressed={value === tab} type="button" onClick={() => setTab(value)}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
      </div>
      <div key={tab + ':' + revision} className={styles.pane}>
        {tab === 'content' ? (
          <>
            {panelTypes.has(layer.type) && <PanelFields titleChild={titleChild} layer={layer} change={change} open={openLayer} insert={addTo} />}
            {children}
          </>
        ) : (
          <>
            {tab === 'layout' && layout}
            <LayerAppearance tab={tab} layer={layer} change={change} />
          </>
        )}
      </div>
    </div>
  );
}
