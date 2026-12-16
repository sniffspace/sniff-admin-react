import { ArrowRight, ChevronLeft, ChevronRight, Image as Photo, Quote } from 'lucide-react';
import styles from './DesignTools.module.css';

// The order of the parts down each whole page layout (builder.pageTemplates.js).
const PAGES: Record<string, string> = {
  page_blank: '', page_content: 'title lines lines', page_legal: 'title list lines', page_landing: 'hero cards row button',
  page_steps: 'hero list button', page_questions: 'title panels panels', page_contact: 'title lines button', page_news: 'title cards cards',
  page_article: 'title picture lines', page_location: 'hero cards panels', page_download: 'title lines button',
  page_thank_you: 'title button', page_home: 'hero cards row cards',
};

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
  const parts = PAGES[design];
  if (parts !== undefined) return (
    <span className={styles.templateThumb} data-page="" aria-hidden="true">
      <span className={styles.thumbPage}>{parts.split(' ').filter(Boolean).map((part, i) => <i key={i} data-part={part} />)}</span>
    </span>
  );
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
