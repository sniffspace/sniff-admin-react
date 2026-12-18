import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';

const catalogue: Catalogue = {
  section: {label: 'Section', holds: true, versions:[1], fields:{background_picture:{kind:'picture',label:'the background picture'}}},
  columns: {label:'Columns', holds:true, versions:[1], fields:{}},
  box: {label:'Box', holds:true, versions:[1], fields:{}},
  heading: {label:'Heading', holds:false, versions:[1], fields:{text:{kind:'text',label:'the text',max:2000}}},
};

it('chooses a structure before changing the draft and inserts content into the chosen column', async()=>{
 const user = userEvent.setup();
 const save = vi.spyOn(builderApi,'save').mockResolvedValue({draft_token:'1.2'});
 try {
 const router=createMemoryRouter([{path:'/edit',element:<BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue} initial={{sections:[]}}/>},{path:'/marketing/pages/garden',element:<p>Another screen</p>}],{initialEntries:['/edit']});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><RouterProvider router={router}/></QueryClientProvider>);
 await user.click(screen.getByRole('button',{name:'Add section'}));
 const chooser=await screen.findByRole('dialog',{name:'Choose a section layout'});
 expect(within(chooser).queryByText(/upload/i)).toBeNull();
 await user.click(within(chooser).getByRole('button',{name:'Two equal columns'}));
 await user.click(screen.getByRole('button',{name:'Column 2'}));
 await user.click(screen.getByRole('button',{name:'Add block'}));
 await user.click(await screen.findByRole('button',{name:'Heading'}));
 await user.click(screen.getByRole('button',{name:'Save draft'}));
 expect(await screen.findByText(/^Draft saved/, { selector: '[role=status]' })).toBeVisible();
 expect(router.state.location.pathname).toBe('/edit');
 const structure=save.mock.calls[0]![2].sections[0]!.blocks![0]!;
 expect(structure.blocks!.map(column=>column.blocks!.map(block=>block.type))).toEqual([[],['heading']]);
 }finally{save.mockRestore();}
});

it('offers the layouts above the page, so the canvas keeps its size, and one panel at a time', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas pageKey="garden" marker="1.1" catalogue={catalogue}
    initial={{ sections: [{ id: 'one', type: 'section', v: 1, blocks: [{ id: 'title', type: 'heading', v: 1, props: { text: 'Garden walk' } }] }] }} /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  const open = async () => {
    await user.click(screen.getByRole('button', { name: 'Add section' }));
    return screen.findByRole('dialog', { name: 'Choose a section layout' });
  };
  const canvas = screen.getByRole('region', { name: 'Page canvas' });
  const before = canvas.innerHTML;
  await user.click(screen.getAllByRole('button', { name: 'Layers' })[0]!);
  expect(canvas).not.toContainElement(await open());
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Canvas' }), 'a phone shows the page behind it').toHaveAttribute('aria-pressed', 'true');
  expect(canvas.innerHTML, 'nothing is put above the page').toBe(before);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Choose a section layout' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add section' })).toHaveFocus();

  await open();
  await user.click(screen.getByRole('button', { name: 'Add block' }));
  expect(await screen.findByRole('dialog', { name: 'Add block' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Choose a section layout' })).toBeNull();

  const chooser = await open();
  expect(screen.queryByRole('dialog', { name: 'Add block' })).toBeNull();
  expect(within(chooser).getByRole('combobox', { name: 'Insert position' })).toHaveDisplayValue('End of page');
  await user.click(within(chooser).getByRole('button', { name: 'Two equal columns' }));
  expect(screen.queryByRole('dialog', { name: 'Choose a section layout' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Column 2' })).toBeInTheDocument();
});
