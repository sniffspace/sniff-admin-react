import styles from './DesignTools.module.css';

/**
 * Shows how much of a picture has been sent, and then that the server is working on it.
 *
 * @param props - The share sent, from 0 to 100 (null when it is not known), and which of several files it is.
 * @returns The message and its progress bar.
 */
export function UploadProgress({ value, place = '' }: { value: number | null; place?: string }) {
  const file = 'picture' + (place && ' ' + place);
  const message = value === 100 ? 'Processing ' + file + '…' : 'Uploading ' + file + (value === null ? '…' : ' · ' + value + '%');
  return <div className={styles.progress} role="status">
    <span>{message}</span>
    <progress aria-label="Picture upload progress" max={100} value={value === null || value === 100 ? undefined : value} />
  </div>;
}
