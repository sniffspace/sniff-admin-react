import { insertionChoices, sectionBoundary, type InsertionTree, type Placement } from './layerInsertion';
import styles from './DesignTools.module.css';

export type Destination = {
  tree: InsertionTree;
  originals?: Record<string, string>;
  cards?: Record<string,string>;
  point: Placement;
  choose: (point: Placement) => void;
};

/**
 * Shows where the new content will appear before the user selects it.
 *
 * @param props - Active document and position picker.
 * @returns A labelled native select usable by keyboard and touch.
 */
export function InsertPosition({destination, whole = false}: {destination?: Destination; whole?: boolean}) {
  if (!destination?.tree.order.length) return null;
  const {tree, originals = {}, point, choose} = destination;
  const options = insertionChoices(tree, originals, whole, destination.cards);
  const target = whole ? sectionBoundary(tree, point) : point;
  const chosen = options.findIndex(({point: p}) => p.id === target.id && p.side === target.side);
  return <label className={styles.insertPosition}>Insert position
    <select value={chosen < 0 ? options.length - 1 : chosen}
      onChange={event => {const option = options[Number(event.target.value)]; if (option) choose(option.point);}}>
      {options.map(({point: p, text}, index) => <option key={p.side + ':' + p.id} value={index}>{text}</option>)}
    </select>
  </label>;
}
