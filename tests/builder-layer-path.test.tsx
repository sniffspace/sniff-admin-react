import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { type Catalogue } from '@/modules/builder/api';

const catalogue: Catalogue = {
  section: { label:'Section', holds:true, versions:[1], fields:{} },
  box: { label:'Container', holds:true, versions:[1], fields:{} },
  heading: { label:'Heading', holds:false, versions:[1], fields:{ text:{kind:'text', label:'Title', max:200} } },
};
const headings = ['First','Second'].map(id => ({ id, type:'heading', v:1, props:{text:id} }));

it('reveals a collapsed branch when the canvas selects a nested block and navigates to its parent', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([{path:'/edit', element:
    <BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue}
      initial={{ sections: [{ id:'top', type:'section', v:1, advanced:{label:'Introduction'}, blocks:[
        { id:'column', type:'box', v:1, advanced:{label:'Right column'}, blocks:headings },
      ] }] }} />}], {initialEntries:['/edit']});
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
  await user.click(screen.getByRole('button',{name:'Collapse all layers'}));
  const canvas = screen.getByRole('region',{name:'Page canvas'});
  await user.click(within(canvas).getByRole('button',{name:'Edit First'}));
  const path = screen.getByRole('list', {name:'Selected layer path', hidden:true});
  expect(within(path).getAllByRole('listitem', {hidden:true}).map(item=>item.textContent)).toEqual(['Introduction','Right column','First']);
  expect(path.closest('[aria-label="Layers"]')).toBeNull();
  expect(document.querySelector('[data-layer-id="First"] [aria-pressed="true"]')).toBeTruthy();
  const close = screen.queryByRole('button', {name:'Close'});
  if (close) await user.click(close);
  await user.click(within(path).getByRole('button',{name:'Select parent Right column'}));
  expect(within(path).getAllByRole('listitem')).toHaveLength(2);
});

it('adds inside a container from the fallback canvas on a touch screen', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([{path:'/edit', element:
    <BuilderCanvas pageKey="garden" marker="none" catalogue={catalogue}
      initial={{ sections: [{ id:'top', type:'section', v:1, advanced:{label:'Introduction'}, blocks:[
        { id:'column', type:'box', v:1, advanced:{label:'Right column'}, blocks:headings },
      ] }] }} />}], {initialEntries:['/edit']});
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
  const canvas = screen.getByRole('region',{name:'Page canvas'});
  await user.click(within(canvas).getByRole('button',{name:'Add inside Right column'}));
  const picker = await screen.findByRole('dialog',{ name:'Add block' });
  expect(within(picker).getByRole('combobox',{ name:'Insert position' })).toHaveDisplayValue(/Inside Right column/i);
});
