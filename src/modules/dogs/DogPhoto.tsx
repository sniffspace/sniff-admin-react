import { useState } from 'react';
import { PawPrint } from 'lucide-react';
import styles from './Dogs.module.css';

interface Props {
  src?: string | null;
  name: string;
  className?: string;
  onOpen?: () => void;
}

/**
 * Shows the dog's profile picture or its paw placeholder when the file is unavailable.
 *
 * @param props - The dog, image source and optional photo viewer.
 * @returns The picture or its accessible placeholder.
 */
export function DogPhoto({ src, name, className = '', onOpen }: Props) {
  const [failed, setFailed] = useState<string>();
  if (!src || src === failed) {
    return <span className={`${className} ${styles.placeholder}`} role="img" aria-label={`No profile photo for ${name || 'this dog'}`}>
      <PawPrint aria-hidden="true" />
    </span>;
  }
  const picture = <img src={src} alt={name} loading="lazy" className={onOpen ? styles.photo : className} onError={() => setFailed(src)} />;
  return onOpen ? <button type="button" className={`${styles.photoButton} ${className}`} onClick={onOpen} aria-label={`Open ${name}'s photo`}>{picture}</button> : picture;
}
