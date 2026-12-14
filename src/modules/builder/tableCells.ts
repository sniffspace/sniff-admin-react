import type { Layer } from './layers';

export interface CellChange {
  id: string;
  row: number;
  column: number;
  value: string;
}

/** Writes one cell of an existing table, including short rows in older saved documents. */
export function writeTableCell(node: Layer, edit: CellChange): Layer {
  const rows = node.props?.rows;
  if (
    node.type !== 'table' ||
    !Array.isArray(rows) ||
    !Number.isInteger(edit.row) ||
    !Number.isInteger(edit.column) ||
    edit.row < 0 ||
    edit.row >= rows.length ||
    edit.column < 0 ||
    edit.column >= 20 ||
    typeof edit.value !== 'string' ||
    edit.value.length > 1000
  )
    return node;
  const width = Math.max(1, ...rows.map((row) => (Array.isArray(row?.cells) ? row.cells.length : 0)));
  if (edit.column >= width) return node;
  const next = rows.map((row, index) => {
    if (index !== edit.row) return row;
    const cells = Array.from(
      { length: Math.max(row.cells?.length ?? 0, edit.column + 1) },
      (_, i) => row.cells?.[i] ?? '',
    );
    cells[edit.column] = edit.value;
    return { ...row, cells };
  });
  return { ...node, props: { ...node.props, rows: next } };
}
