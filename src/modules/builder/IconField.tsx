import { BuilderLoading } from './BuilderLoading';
import { useEffect, useRef, useState } from 'react';
import { Shapes, type LucideIcon } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import styles from './IconField.module.css';

type Icons = readonly (readonly [string, LucideIcon | null])[];

/**
 * Loads the icons the site can draw the first time an Icon block is opened, and keeps them for the next one.
 *
 * @returns The icons, or null while they are on their way.
 */
function useSiteIcons(): Icons | null {
  const [icons, setIcons] = useState<Icons | null>(null);
  useEffect(() => {
    let live = true;
    void import('./siteIcons').then(module => { if (live) setIcons(module.SITE_ICONS); });
    return () => { live = false; };
  }, []);
  return icons;
}

/**
 * Draws one icon of the site, or its name when the admin has no picture of it.
 *
 * @param props - The icon's picture, if the admin has one, and its size.
 * @returns The picture or the short stand-in.
 */
function Glyph({ icon: Icon, size }: { icon: LucideIcon | null | undefined; size: number }) {
  return Icon ? <Icon size={size} aria-hidden="true" /> : <b aria-hidden="true">Aa</b>;
}

interface Props {
  label: string;
  value: string;
  required: boolean;
  change: (name: string) => void;
}

/**
 * Picks the Icon block's icon from the ones the visitor app can draw, instead of typing its name.
 *
 * @param props - The field's name, the icon saved now, whether one must be chosen, and what a choice does.
 * @returns The icon chosen now with its button, and the window of icons while it is open.
 */
export function IconField({ label, value, required, change }: Props) {
  const icons = useSiteIcons();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const known = icons?.find(([name]) => name === value);
  const term = search.trim().toLowerCase().replace(/\s+/g, '-');
  const shown = icons?.filter(([name]) => name.includes(term)) ?? [];
  /**
   * Uses an icon and gives the keyboard back to the button that opened the window.
   *
   * @param name - The icon's name, as the visitor app knows it.
   */
  const choose = (name: string) => {
    change(name);
    setOpen(false);
    setSearch('');
    requestAnimationFrame(() => opener.current?.focus());
  };
  return <fieldset className={styles.field}>
    <legend>{label}{required && <span aria-hidden="true"> *</span>}</legend>
    <div className={styles.current}>
      <span>{known ? <Glyph icon={known[1]} size={22} /> : <Shapes size={22} aria-hidden="true" />}</span>
      <span>{value || 'No icon chosen'}</span>
      <Button ref={opener} size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>Choose icon</Button>
    </div>
    {icons && value && !known && <p className={styles.problem} role="alert">The site cannot show this icon. Choose another.</p>}
    <Modal open={open} size="lg" title="Choose an icon" onClose={() => { setOpen(false); setSearch(''); }}>
      <div className={styles.picker}>
        <label>
          <span className="visually-hidden">Search icons</span>
          <input type="search" placeholder="Search icons" maxLength={60} value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        {!icons ? <BuilderLoading label="Loading icons…" collection /> : shown.length ? <ul className={styles.grid}>
          {shown.map(([name, icon]) => <li key={name}>
            <button type="button" aria-label={name} title={name} aria-pressed={name === value} onClick={() => choose(name)}>
              <Glyph icon={icon} size={22} /><small aria-hidden="true">{name}</small>
            </button>
          </li>)}
        </ul> : <p className={styles.empty} role="status">No icon has that name.</p>}
      </div>
    </Modal>
  </fieldset>;
}
