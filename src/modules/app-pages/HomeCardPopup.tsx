import { Button, inputClassName } from '@/components/ui';
import { BuilderPictureField, PictureBase } from '../builder/BuilderPictureField';
import { EditorPopover } from '../builder/EditorPopover';
import type { HomeCardSelection, HomeCardStyle } from './nativeDesign';
import styles from '../builder/PageSeoPanel.module.css';

/**
 * Edits one homepage card while its destination and count continue to follow the source.
 * @param props - The selected card, its draft settings and the editor callbacks.
 * @returns The card editing dialog.
 */
export function HomeCardPopup({
  card,
  style,
  base,
  change,
  close,
}: {
  card: HomeCardSelection;
  style: HomeCardStyle;
  base: string | null;
  change: (next: HomeCardStyle) => void;
  close: () => void;
}) {
  const metric = card.key.startsWith('stats_section.');
  const hasBundledPicture = card.key.startsWith('activity_section.') && !card.image;
  return (
    <EditorPopover open title={card.name || 'Homepage card'} onClose={close}>
      <div className={styles.panel}>
        <label className={styles.field}>
          Display name
          <input
            className={inputClassName}
            maxLength={255}
            value={style.title ?? card.name}
            onChange={(e) => change({ ...style, title: e.target.value })}
          />
        </label>
        {!metric && (
          <PictureBase.Provider value={base}>
            <BuilderPictureField
              label="Card picture"
              value={style.image ?? card.image}
            fallbackLabel={hasBundledPicture && style.image === undefined ? 'Default activity picture' : undefined}
              change={(image) => change({ ...style, image })}
            />
          {style.image !== undefined && (card.image || hasBundledPicture) && (
            <Button size="sm" variant="ghost" onClick={() => {
              const original = { ...style };
              delete original.image;
              change(original);
            }}>Use original picture</Button>
          )}
          </PictureBase.Provider>
        )}
        {card.value !== undefined && (
          <label className={styles.field}>
            Display text
            <input
              className={inputClassName}
              maxLength={255}
              value={style.wording ?? card.value}
              onChange={(e) => change({ ...style, wording: e.target.value })}
            />
          </label>
        )}
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={style.enabled !== false}
            onChange={(e) => change({ ...style, enabled: e.target.checked })}
          />{' '}
          Show this card
        </label>
        <Button onClick={close} variant="primary">
          Done
        </Button>
      </div>
    </EditorPopover>
  );
}
