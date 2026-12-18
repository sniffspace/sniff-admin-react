import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { ContentBlock } from '@/modules/builder/ContentBlock';
import { builderApi, type Catalogue } from '@/modules/builder/api';

const catalogue: Catalogue = {
  section: { label:'Section', holds:true, versions:[1], fields:{} },
  box: { label:'Container', holds:true, versions:[1], fields:{} },
  heading: { label:'Heading', holds:false, versions:[1], fields:{ text:{kind:'text', label:'Title', max:200} } },
};
const headings = ['First','Second'].map(id => ({ id, type:'heading', v:1, props:{text:id} }));

it('drops a new library heading below the chosen item, overriding the previous insertion choice', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(builderApi, 'save').mockResolvedValue({draft_token:'1.2'});
  try {
    const router = createMemoryRouter([{path:'/edit', element:
      <BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue}
        initial={{ sections: [{ id:'top', type:'section', v:1, blocks:[
          { id:'column', type:'box', v:1, blocks:headings },
        ] }] }} />}], {initialEntries:['/edit']});
    render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
    await user.click(screen.getByRole('button',{name:'Actions for First'}));
    await user.click(screen.getByRole('menuitem',{name:'Add above'}));
    const tile = within(await screen.findByRole('dialog',{name:'Add block'})).getByRole('button',{name:'Heading'});
    expect(tile).toHaveAttribute('draggable','true');
    const canvas = screen.getByRole('region',{name:'Page canvas'});
    const target = within(canvas).getByRole('button',{name:'Edit First'}).closest('[data-editor-layer]')!;
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ top: 40, height: 70, left:0, width:250, bottom:110 } as DOMRect);
    const transfer = { setData:vi.fn(), types:[] };
    fireEvent.dragStart(tile,{dataTransfer:transfer});
    for(const name of ['dragover','drop']){
      const event = new MouseEvent(name, {bubbles:true,cancelable:true,clientY:99,clientX:80});
      Object.defineProperty(event,'dataTransfer',{value:transfer});
      fireEvent(target,event);
    }
    fireEvent.dragEnd(tile);
    await user.click(screen.getByRole('button',{name:'Save draft'}));
    expect(await screen.findByText(/^Draft saved/,{selector:'[role=status]'})).toBeVisible();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![2].sections[0]!.blocks?.[0]?.blocks?.map(n=>n.props?.text)).toEqual(['First','New heading','Second']);
  } finally { save.mockRestore(); }
});

it('opens only one accordion answer at a time in a disconnected editor and preserves editing', async () => {
  const select = vi.fn();
  const user = userEvent.setup();
  render(<ContentBlock index={0} select={select} block={{id:'faq', type:'accordion', v:1, props:{labels:['Opening','Closing']}, blocks:headings}} />);
  const opening = screen.getByRole('button',{name:'Opening'});
  const closing = screen.getByRole('button',{name:'Closing'});
  await user.click(opening);
  expect(opening).toHaveAttribute('aria-expanded','true');
  await user.click(closing);
  expect(opening).toHaveAttribute('aria-expanded','false');
  expect(closing).toHaveAttribute('aria-expanded','true');
  expect(select).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button',{name:'Edit Second'}));
  expect(select).toHaveBeenCalledWith('Second');
});


it.each(['tabs','show_more','carousel'])('operates %s without opening the settings panel', async type => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(<ContentBlock index={0} select={select} block={{id:'features',type,v:1,props:{labels:['One','Two']},blocks:headings}} />);
  expect(screen.queryByRole('button',{name:'Edit Second'})).toBeNull();
  const name = type === 'tabs' ? 'Two' : type === 'carousel' ? 'Next slide' : 'Show more';
  await user.click(screen.getByRole('button',{name}));
  expect(screen.getByRole('button',{name:'Edit Second'})).toBeVisible();
  expect(select).not.toHaveBeenCalled();
});
