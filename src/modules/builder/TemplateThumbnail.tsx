import { ArrowRight, ChevronLeft, ChevronRight, Image as Photo, Quote } from 'lucide-react';
import styles from './DesignTools.module.css';

/** Draws the structure of each preset at a glance without loading visitor pictures or fonts. */
export function TemplateThumbnail({ design }: { design: string }) {
  const picture = (
    <span className={styles.thumbPhoto}>
      <Photo size={18} />
    </span>
  );
  const words = (
    <span className={styles.thumbWords}>
      <b />
      <i />
      <i />
    </span>
  );
  const cards = (
    <>
      {[0, 1, 2].map((i) => (
        <span key={i} className={styles.thumbCard}>
          <b />
          {words}
        </span>
      ))}
    </>
  );
  const slider = design.endsWith('_slider');
  let content;
  if (design === 'gallery')
    content = (
      <>
        {picture}
        {picture}
        {picture}
      </>
    );
  else if (slider)
    content = (
      <>
        <ChevronLeft size={13} />
        {design === 'picture_slider' ? (
          picture
        ) : design === 'story_slider' ? (
          <>
            {picture}
            {words}
          </>
        ) : (
          cards
        )}
        <ChevronRight size={13} />
      </>
    );
  else if (design === 'image_text')
    content = (
      <>
        {picture}
        {words}
      </>
    );
  else if (design === 'cards' || design === 'features') content = cards;
  else if (design === 'quote')
    content = (
      <>
        <Quote size={22} />
        {words}
      </>
    );
  else if (design === 'comparison')
    content = (
      <span className={styles.thumbTable}>
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  else if (design === 'numbers')
    content = (
      <>
        <strong>12</strong>
        <strong>48</strong>
      </>
    );
  else if (design === 'hero' || design === 'call_to_action')
    content = (
      <>
        {words}
        <span className={styles.thumbCta}>
          <ArrowRight size={12} />
        </span>
      </>
    );
  else if (design === 'steps' || design === 'links' || design === 'tabs')
    content = (
      <>
        {words}
        {words}
      </>
    );
  else content = words;
  return (
    <span className={styles.templateThumb} data-design={design} aria-hidden="true">
      {content}
    </span>
  );
}
