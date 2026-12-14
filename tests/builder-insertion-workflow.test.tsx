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
 const router=createMemoryRouter([{path:'/edit',element:<BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue} initial={{sections:[]}}/>},{path:'/marketing/pages/garden',element:<p>Garden draft saved</p>}],{initialEntries:['/edit']});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><RouterProvider router={router}/></QueryClientProvider>);
 await user.click(screen.getByRole('button',{name:'Add section'}));
 const chooser=await screen.findByRole('group',{name:'Choose a section layout'});
 expect(within(chooser).queryByText(/upload/i)).toBeNull();
 await user.click(within(chooser).getByRole('button',{name:'Two equal columns'}));
 await user.click(screen.getByRole('button',{name:'Column 2'}));
 await user.click(screen.getByRole('button',{name:'Add block'}));
 await user.click(await screen.findByRole('button',{name:'Heading'}));
 await user.click(screen.getByRole('button',{name:'Save draft'}));
 expect(await screen.findByText('Garden draft saved')).toBeVisible();
 const structure=save.mock.calls[0]![2].sections[0]!.blocks![0]!;
 expect(structure.blocks!.map(column=>column.blocks!.map(block=>block.type))).toEqual([[],['heading']]);
 }finally{save.mockRestore();}
});
