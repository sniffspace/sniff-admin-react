import styles from './SpaceTime.module.css';

/** Renders the API's local time for the space associated with this event. */
export function SpaceTime({ text }: { text?: string | null }) {
  return text ? <small className={styles.spaceTime}>Space time <span>{text}</span></small> : null;
}
