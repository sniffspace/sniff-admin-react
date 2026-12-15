import { InsertPosition, type Destination } from './InsertPosition';
import { X } from 'lucide-react';
import { sectionStructures } from './sectionStructures';
import styles from './DesignTools.module.css';

/** Offers layout choices in the editor when the visitor canvas is unavailable or the toolbar is used. */
export function SectionLayoutPicker({ choose, close, destination }: { destination?: Destination; choose: (id: string) => void; close: () => void }) {
  return (
    <section className={styles.structurePicker} role="group" aria-label="Choose a section layout">
      <header>
        <h3>Choose a section layout</h3>
        <button type="button" onClick={close} aria-label="Cancel section insertion">
          <X size={16} />
        </button>
      </header>
      <InsertPosition destination={destination} whole />
      <div>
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
    </section>
  );
}
