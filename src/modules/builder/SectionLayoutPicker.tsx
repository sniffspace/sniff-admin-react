import { EditorPopover } from './EditorPopover';
import { InsertPosition, type Destination } from './InsertPosition';
import { sectionStructures } from './sectionStructures';
import styles from './DesignTools.module.css';

interface Props {
  destination?: Destination;
  choose: (id: string) => void;
  close: () => void;
}

/**
 * Offers the section layouts in a panel over the page, like the other editor tools. Drawn inside the
 * canvas column it took the page's own height, and the page shrank while a layout was being chosen.
 *
 * @param props - Where the section goes, and what choosing and closing call.
 * @returns The floating panel.
 */
export function SectionLayoutPicker({ choose, close, destination }: Props) {
  return (
    <EditorPopover open size="lg" title="Choose a section layout" backLabel="Back to canvas" onClose={close}>
      <InsertPosition destination={destination} whole />
      <div className={styles.structures}>
        {sectionStructures.map((choice) => (
          <button type="button" key={choice.id} onClick={() => choose(choice.id)}>
            <span aria-hidden="true">
              {choice.widths.map((width, i) => (
                <i key={i} style={{ flex: width }} />
              ))}
            </span>
            {choice.name}
          </button>
        ))}
      </div>
    </EditorPopover>
  );
}
