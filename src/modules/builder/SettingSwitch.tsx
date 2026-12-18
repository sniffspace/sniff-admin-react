import styles from './Inspector.module.css';

interface Props {
  label: string;
  on: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
}

/**
 * An on or off setting. Every panel of both editors uses this one, so a switch always looks the same and
 * sits in the same place.
 *
 * @param props - What the switch turns on, whether it is on, and what a change does.
 * @returns One labelled switch.
 */
export function SettingSwitch({ label, on, change, disabled }: Props) {
  return <label className={styles.switch}>{label}
    <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={event => change(event.target.checked)} />
  </label>;
}
