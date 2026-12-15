import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WordingCanvas } from '@/modules/app-pages/WordingCanvas';
import type { AppPage } from '@/modules/app-pages/api';

it('finds a late label by its words and opens that exact field without loading the original form', () => {
  const open = vi.fn();
  const fields = Array.from({length: 311}, (_, i) => ({ label:'Label '+i, path:'page/managed_content/text/label_'+i+'/value' }));
  const page = { page_fields:fields, sections:[], key:'space_details', name:'Space details' } as unknown as AppPage;
  const values = Object.fromEntries(fields.map(({path},i)=>[path,i===310?'Booking code':'Same']));
  render(<WordingCanvas page={page} values={values} problems={{}} onSelect={open} />);
  expect(screen.getAllByRole('button').length).toBeLessThan(60);
  fireEvent.change(screen.getByRole('searchbox'), {target:{value:'bOoKiNg'}});
  fireEvent.click(screen.getByRole('button',{name:/Booking code/}));
  expect(open).toHaveBeenCalledWith({kind:'field',section:'',path:fields[310]!.path});
  expect(document.querySelector('iframe')).toBeNull();
});
