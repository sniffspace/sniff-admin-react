import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {createMemoryRouter,RouterProvider} from 'react-router';
import {expect,it,vi} from 'vitest';
import {BuilderCanvas} from '../src/modules/builder/BuilderCanvas';
import {builderApi} from '../src/modules/builder/api';

it('publishes from the editor using the saved token and offers the public address',async()=>{
 const save=vi.spyOn(builderApi,'save').mockResolvedValue({draft_token:'1.2'});
 const publish=vi.spyOn(builderApi,'publish').mockResolvedValue({version:1});
 const user=userEvent.setup();
 const router=createMemoryRouter([{path:'/edit',element:<BuilderCanvas pageKey="garden" pageName="Garden" marker="1.1" canPublish publicUrl="https://visitor.example.test/garden" catalogue={{section:{label:'Section',holds:true,versions:[1],fields:{}}}} initial={{sections:[]}}/>},{path:'/marketing/pages/garden',element:<p>Page saved</p>}],{initialEntries:['/edit']});
 try{
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router}/></QueryClientProvider>);
  await user.click(screen.getByRole('button',{name:'Add section'}));
  await user.click(screen.getByRole('button',{name:'One column'}));
  await user.click(screen.getByRole('button',{name:'Publish'}));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Publish'}));
  expect(await screen.findByRole('link',{name:'View live page'})).toHaveAttribute('href','https://visitor.example.test/garden');
  expect(save).toHaveBeenCalledTimes(1);expect(publish).toHaveBeenCalledWith('garden','1.2');
 }finally{save.mockRestore();publish.mockRestore();}
});
