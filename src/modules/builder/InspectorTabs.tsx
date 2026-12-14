import { useState, type ReactNode } from 'react';
import { LayoutGrid, Paintbrush, Settings2, Type } from 'lucide-react';
import { LayerAppearance, type AppearanceTab } from './LayerAppearance';
import type { Layer } from './layers';
import styles from './DesignTools.module.css';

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
}: {
  layer: Layer;
  change: (layer: Layer) => void;
  children: ReactNode;
  layout?: ReactNode;
  initial?: Tab;
  advanced?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(initial);
  return (
    <div className={styles.inspectorTabs}>
      {advanced && (
        <label className={styles.check}>
          <input
            role="switch"
            type="checkbox"
            checked={
              !['phone', 'tablet', 'desktop'].every(
                (device) => Array.isArray(layer.advanced?.hide_on) && layer.advanced.hide_on.includes(device),
              )
            }
            onChange={(event) =>
              change({
                ...layer,
                advanced: { ...layer.advanced, hide_on: event.target.checked ? [] : ['phone', 'tablet', 'desktop'] },
              })
            }
          />{' '}
          Show on page
        </label>
      )}
      <div role="group" aria-label="Settings categories">
        {tabs
          .filter(([value]) => advanced || value !== 'advanced')
          .map(([value, label, Icon]) => (
            <button key={value} aria-pressed={value === tab} type="button" onClick={() => setTab(value)}>
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
      </div>
      <div key={tab}>
        {tab === 'content' ? (
          children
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
