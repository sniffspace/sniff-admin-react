import {it,expect} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {useState} from 'react';
import {TableGridEditor} from '../src/modules/builder/TableGridEditor';
it('keeps the table rectangular while editing a cell and adding columns and rows',()=>{
 function Fixture(){const [rows,setRows]=useState([{cells:['Garden','Price']},{cells:['North']}]);return <TableGridEditor rows={rows} change={setRows} maxRows={200} maxColumns={20} maxLength={1000}/>;}
 render(<Fixture/>);
 fireEvent.change(screen.getByLabelText('Row 2, column 2'),{target:{value:'$5'}});
 fireEvent.click(screen.getByRole('button',{name:'Add column'}));
 fireEvent.click(screen.getByRole('button',{name:'Add row'}));
 expect(screen.getByLabelText('Row 2, column 2')).toHaveValue('$5');
 expect(screen.getByLabelText('Row 3, column 3')).toBeInTheDocument();
});

it('moves and removes the row or column of the chosen cell, and follows it', () => {
  function Fixture() {
    const [rows, setRows] = useState([{ cells: ['Garden', 'Price'] }, { cells: ['North', '$5'] }, { cells: ['South', '$7'] }]);
    return <><TableGridEditor rows={rows} change={setRows} maxRows={200} maxColumns={20} maxLength={1000} /><output>{JSON.stringify(rows.map(row => row.cells))}</output></>;
  }
  render(<Fixture />);
  const stored = () => JSON.parse(screen.getByRole('status').textContent!) as string[][];
  fireEvent.focus(screen.getByLabelText('Row 3, column 2'));
  expect(screen.getByRole('button', { name: 'Move row 3 down' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Move row 3 up' }));
  expect(stored()).toEqual([['Garden', 'Price'], ['South', '$7'], ['North', '$5']]);
  // The tools stay with the row that moved, so a second press moves the same one again.
  expect(screen.getByRole('button', { name: 'Move row 2 up' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Move column 2 left' }));
  expect(stored()).toEqual([['Price', 'Garden'], ['$7', 'South'], ['$5', 'North']]);
  expect(screen.getByRole('button', { name: 'Move column 1 left' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove row 2' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove column 1' }));
  expect(stored()).toEqual([['Garden'], ['North']]);
  expect(screen.getByRole('button', { name: 'Remove column 1' })).toBeDisabled();
});
