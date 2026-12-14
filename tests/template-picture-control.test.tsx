import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {expect,it,vi} from 'vitest';
import {BlockFields} from '../src/modules/builder/BlockFields';
import {http} from '../src/lib/http';

it('replaces the selected template picture through the media upload without changing its alt text',async()=>{
 const change=vi.fn();const post=vi.spyOn(http,'post').mockResolvedValue({id:9,url:'https://pics.example.test/page-builder/2026/12/photo-320.webp',width:320,height:240});
 try{
 render(<QueryClientProvider client={new QueryClient()}><BlockFields fields={{src:{kind:'picture',label:'the picture'}}} values={{src:'about.webp',alt:'Garden path'}} change={change}/></QueryClientProvider>);
 const input=screen.getByLabelText('Replace picture');
 await userEvent.upload(input,new File(['test'],'garden.png',{type:'image/png'}));
 await waitFor(()=>expect(change).toHaveBeenCalledWith({src:'https://pics.example.test/page-builder/2026/12/photo-320.webp',alt:'Garden path'}));
 expect(post.mock.calls[0]?.[0]).toBe('/builder/media');
 expect((post.mock.calls[0]?.[1] as FormData).get('file')).toBeInstanceOf(File);
 }finally{post.mockRestore();}
});
