import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PageCanvas } from '@/modules/app-pages/PageCanvas';
import { DESIGN_PATH } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';

it('shows inserted sections in draft order and lets the editor open the Blog block without a live visitor frame', async () => {
  const page = {key:'about', name:'About', page_fields:[], sections:[], builder_layout:{}} as unknown as AppPage;
  const open=vi.fn();
  const values={ [DESIGN_PATH]:JSON.stringify({version:1,order:['last','first','removed'],names:{},styles:{},hidden:['removed'],blocks:[
    {id:'first',type:'section',v:1,blocks:[{id:'end',type:'heading',v:1,props:{text:'After articles'}}]},
    {id:'last',type:'section',v:1,blocks:[{id:'recent',type:'news_list',v:1,props:{title:'Canine stories',cta_label:'See stories'}}]},
    {id:'removed',type:'section',v:1,blocks:[{id:'old',type:'heading',v:1,props:{text:'Removed content'}}]},
  ]})};
  const {container}=render(<PageCanvas page={page} values={values} device="phone" pictureUrl={()=>null} onBlock={open} />);
  expect(container.textContent).toMatch(/Canine stories.*See stories.*After articles/);
  expect(screen.queryByText('Removed content')).toBeNull();
  await userEvent.click(screen.getByRole('button',{name:'Edit Blog articles'}));
  expect(open).toHaveBeenCalledWith('recent');
});
