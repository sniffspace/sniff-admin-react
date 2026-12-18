import { cardDrag, movedItems } from '../app-pages/cardOrder';
import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import { ItemTools } from './ListItem';
import styles from './TableGridEditor.module.css';

type Row = { cells: string[] };
interface Props {
  rows: Row[];
  change: (rows: Row[]) => void;
  maxRows: number;
  maxColumns: number;
  maxLength: number;
}

/**
 * Swaps an entry with its neighbour.
 *
 * @param list - The rows, or the cells of one row.
 * @param from - The entry's position.
 * @param by - One place back or on.
 * @returns A new list in the new order.
 */
const swapped = <T,>(list: T[], from: number, by: -1 | 1) =>
  list.map((entry, i) => (i === from ? list[from + by]! : i === from + by ? list[from]! : entry));

/**
 * Edits a table's cells where they stand. The row and the column of the cell being typed in can be moved
 * or removed with the buttons under the table.
 *
 * @param props - The rows, the limits the server sets, and what a change does.
 * @returns The table as a grid of text boxes.
 */
export function TableGridEditor({ rows, change, maxRows, maxColumns, maxLength }: Props) {
  const group = useId();
  const [selected, setSelected] = useState<[number, number]>([0, 0]);
  const width = Math.max(1, ...rows.map((row) => row.cells?.length ?? 0));
  const grid = (rows.length ? rows : [{ cells: [''] }]).map((row) => ({
    cells: Array.from({ length: width }, (_, index) => row.cells?.[index] ?? ''),
  }));
  const rowIndex = Math.min(selected[0], grid.length - 1);
  const columnIndex = Math.min(selected[1], width - 1);
  return (
    <div className={styles.editor}>
      <div className={styles.scroll}>
        <table>
          <caption>Table contents</caption>
          <thead>
            <tr>
              <td />
              {grid[0]!.cells.map((_, i) => (
                <th key={i} scope="col" data-chosen={i === columnIndex || undefined}>
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                <th scope="row" data-chosen={r === rowIndex || undefined} title="Drag to move row"
                  {...cardDrag(group,String(r),grid.length > 1 ? intent => {
                    const changed = movedItems(grid,intent);
                    if (!changed) return;
                    change(changed.next);
                    setSelected([changed.to,columnIndex]);
                  } : undefined)}>{r + 1}</th>
                {row.cells.map((cell, c) => (
                  <td key={c}>
                    <textarea
                      rows={1}
                      maxLength={maxLength}
                      aria-label={'Row ' + (r + 1) + ', column ' + (c + 1)}
                      value={cell}
                      onFocus={() => setSelected([r, c])}
                      onChange={(e) =>
                        change(
                          grid.map((x, i) =>
                            i === r ? { cells: x.cells.map((v, j) => (j === c ? e.target.value : v)) } : x,
                          ),
                        )
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.chosen}>
        <span>Row {rowIndex + 1}</span>
        <ItemTools name={'row ' + (rowIndex + 1)} first={rowIndex === 0} last={rowIndex === grid.length - 1}
          move={(by) => { change(swapped(grid, rowIndex, by)); setSelected([rowIndex + by, columnIndex]); }}
          remove={grid.length > 1 ? () => change(grid.filter((_, i) => i !== rowIndex)) : undefined} />
      </div>
      <div className={styles.chosen}>
        <span>Column {columnIndex + 1}</span>
        <ItemTools sideways name={'column ' + (columnIndex + 1)} first={columnIndex === 0} last={columnIndex === width - 1}
          move={(by) => { change(grid.map((row) => ({ cells: swapped(row.cells, columnIndex, by) }))); setSelected([rowIndex, columnIndex + by]); }}
          remove={width > 1 ? () => change(grid.map((row) => ({ cells: row.cells.filter((_, i) => i !== columnIndex) }))) : undefined} />
      </div>
      <div className={styles.tools}>
        <Button size="sm" icon={<Plus size={15} aria-hidden="true" />} disabled={grid.length >= maxRows}
          onClick={() => change([...grid, { cells: Array(width).fill('') }])}>
          Add row
        </Button>
        <Button size="sm" icon={<Plus size={15} aria-hidden="true" />} disabled={width >= maxColumns}
          onClick={() => change(grid.map((row) => ({ cells: [...row.cells, ''] })))}>
          Add column
        </Button>
      </div>
    </div>
  );
}
