import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin } from 'lucide-react';
import { Field, inputClassName } from '@/components/ui';
import { chooseAddress, suggestAddresses } from './googleAddress';
import type { PickedAddress, Prediction } from './googleAddress';
import styles from './SpaceEdit.module.css';

interface Props { value: string; onType: (value: string) => void; onSelect: (place: PickedAddress) => void; disabled?: boolean; error?: string }
export function GoogleAddressField({ value, onType, onSelect, disabled, error }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [focused, setFocused] = useState(false);
  const [items, setItems] = useState<Prediction[]>([]);
  const [selected, setSelected] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [box, setBox] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  useEffect(() => {
    if (!focused || value.trim().length < 3 || disabled) { setItems([]); return; }
    const current = ++request.current;
    const timer = window.setTimeout(async () => {
      setBusy(true); setMessage('');
      try { const results = await suggestAddresses(value); if (current === request.current) { setItems(results); setSelected(-1); } }
      catch (cause) { if (current === request.current) { setItems([]); setMessage(cause instanceof Error ? cause.message : 'Address search is unavailable.'); } }
      finally { if (current === request.current) setBusy(false); }
    }, 280);
    return () => { window.clearTimeout(timer); request.current += 1; };
  }, [value, focused, disabled]);
  useEffect(() => {
    if (!focused || (!items.length && !message && !busy)) { setBox(null); return; }
    const locate = () => {
      const rect = input.current?.getBoundingClientRect();
      if (!rect) return;
      const up = window.innerHeight - rect.bottom < 270 && rect.top > 270;
      setBox({ left: rect.left, top: up ? rect.top - 8 : rect.bottom + 6, width: rect.width, up });
    };
    locate();
    window.addEventListener('resize', locate);
    window.addEventListener('scroll', locate, true);
    return () => { window.removeEventListener('resize', locate); window.removeEventListener('scroll', locate, true); };
  }, [focused, items.length, message, busy]);
  const pick = async (item: Prediction) => {
    setBusy(true); setMessage('');
    try { const place = await chooseAddress(item); if (!place) { setMessage('Choose a full Australian street address with a suburb, state and postcode.'); return; } onSelect(place); setItems([]); setFocused(false); }
    catch { setMessage('Could not read that address. Please choose it again or enter the place manually.'); }
    finally { setBusy(false); }
  };
  return <Field label="Address" error={error} hint="Start typing, then choose a Google suggestion to set the address and map position together.">
    {({ id, describedBy, invalid }) => <>
      <input ref={input} id={id} className={inputClassName} value={value} maxLength={255} disabled={disabled} autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={Boolean(box && items.length)} aria-controls={box && items.length ? `${id}-suggestions` : undefined} aria-activedescendant={box && selected >= 0 && selected < items.length ? `${id}-suggestion-${selected}` : undefined} aria-describedby={describedBy} aria-invalid={invalid || undefined}
        onFocus={() => setFocused(true)} onBlur={() => window.setTimeout(() => setFocused(false), 150)} onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape') { setFocused(false); setItems([]); } else if (event.key === 'ArrowDown' && items.length) { event.preventDefault(); setSelected((n) => (n + 1) % items.length); } else if (event.key === 'ArrowUp' && items.length) { event.preventDefault(); setSelected((n) => (n <= 0 ? items.length - 1 : n - 1)); } else if (event.key === 'Enter' && selected >= 0 && items[selected]) { event.preventDefault(); void pick(items[selected]); } }} />
      {box ? createPortal(<div className={styles.addressSuggestions} style={{ left: box.left, top: box.top, width: box.width, transform: box.up ? 'translateY(-100%)' : undefined }}>
        {busy ? <p role="status">Searching addresses…</p> : null}
        {message ? <p role="alert">{message}</p> : null}
        {items.length > 0 && <div id={`${id}-suggestions`} role="listbox" aria-label="Australian address suggestions">{items.map((item, index) => <button key={`${item.text}-${index}`} id={`${id}-suggestion-${index}`} type="button" role="option" aria-selected={index === selected} tabIndex={-1} className={styles.addressSuggestion} onMouseDown={(event) => event.preventDefault()} onClick={() => void pick(item)}><MapPin size={16} aria-hidden="true" />{item.text}</button>)}</div>}
        {items.length ? <div className={styles.googleAttribution}><img src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png" alt="Powered by Google" /></div> : null}
      </div>, document.body) : null}
    </>}
  </Field>;
}
