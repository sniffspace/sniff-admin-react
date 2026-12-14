import { useState } from 'react';
import { Button } from '@/components/ui';
import styles from './TableGridEditor.module.css';

type Row = { cells: string[] };
interface Props {
  rows: Row[];
  change: (rows: Row[]) => void;
  maxRows: number;
  maxColumns: number;
  maxLength: number;
}

/** Edits table cells together and applies row and column operations to the selected cell. */
export function TableGridEditor({ rows, change, maxRows, maxColumns, maxLength }: Props) {
  const [selected, setSelected] = useState<[number, number]>([0, 0]);
  const width = Math.max(1, ...rows.map((row) => row.cells?.length ?? 0));
  const grid = (rows.length ? rows : [{ cells: [''] }]).map((row) => ({
    cells: Array.from({ length: width }, (_, index) => row.cells?.[index] ?? ''),
  }));
  const rowIndex = Math.min(selected[0], grid.length - 1);
  const columnIndex = Math.min(selected[1], width - 1);
  return (
    <div className={styles.editor}>
      <div className={styles.tools}>
        <Button
          size="sm"
          disabled={grid.length >= maxRows}
          onClick={() => change([...grid, { cells: Array(width).fill('') }])}
        >
          Add row
        </Button>
        <Button
          size="sm"
          disabled={width >= maxColumns}
          onClick={() => change(grid.map((row) => ({ cells: [...row.cells, ''] })))}
        >
          Add column
        </Button>
      </div>
      <div className={styles.scroll}>
        <table>
          <caption>Table contents</caption>
          <thead>
            <tr>
              <td />
              {grid[0]!.cells.map((_, i) => (
                <th key={i} scope="col">
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                <th scope="row">{r + 1}</th>
                {row.cells.map((cell, c) => (
                  <td key={c}>
                    <textarea
                      rows={2}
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
      <div className={styles.tools}>
        <Button
          size="sm"
          variant="ghost"
          disabled={grid.length <= 1}
          onClick={() => change(grid.filter((_, i) => i !== rowIndex))}
        >
          Remove row {rowIndex + 1}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={width <= 1}
          onClick={() => change(grid.map((row) => ({ cells: row.cells.filter((_, i) => i !== columnIndex) })))}
        >
          Remove column {columnIndex + 1}
        </Button>
      </div>
    </div>
  );
}
