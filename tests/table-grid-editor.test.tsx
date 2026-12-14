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
