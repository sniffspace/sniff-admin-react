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

it('inserts a block immediately before a nested heading without leaving its column', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(builderApi, 'save').mockResolvedValue({draft_token:'1.2'});
  try {
    const router = createMemoryRouter([
      {path:'/edit',element:<BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue}
        initial={{ sections: [{ id:'first', type:'section', v:1, blocks:[
          { id:'box', type:'box', v:1, blocks:[
            { id:'old', type:'heading', v:1, props:{text:'Welcome'} },
            { id:'last', type:'heading', v:1, props:{text:'Last'} },
          ] },
        ] }] }} />},
      {path:'/marketing/pages/garden',element:<p>Another screen</p>},
    ],{initialEntries:['/edit']});
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
    await user.click(screen.getByRole('button',{name:'Actions for Welcome'}));
    await user.click(screen.getByRole('menuitem',{name:'Add above'}));
    const library=await screen.findByRole('dialog',{name:'Add block'});
    expect(within(library).getByLabelText('Insert position')).toHaveDisplayValue(/Above Welcome/);
    await user.click(within(library).getByRole('button',{name:'Heading'}));
    await user.click(screen.getByRole('button',{name:'Save draft'}));
    expect(await screen.findByText(/^Draft saved/, { selector: '[role=status]' })).toBeVisible();
    const result=save.mock.calls[0]![2].sections;
    expect(result).toHaveLength(1);
    expect(result[0]?.blocks?.[0]?.blocks?.map(block=>block.props?.text)).toEqual(['New heading','Welcome','Last']);
  } finally {save.mockRestore();}
});
