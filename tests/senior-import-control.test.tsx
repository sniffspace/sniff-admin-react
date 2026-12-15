import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react';
import { DesignLibrary } from '@/modules/builder/DesignLibrary';

const section = { id:'one', type:'section', v:1, blocks:[] };
const layout = { format:'sniffspace-layout', version:1, name:'A layout', sections:[section] };
const design = {version:1, order:['one'], hidden:[], names:{}, styles:{}, blocks:[section]};
afterEach(() => vi.restoreAllMocks());

/**
 * Opens the import panel with a file input and no connection to storage.
 *
 * @returns Import, restore and preview controls.
 */
function mount() {
  const onTry = vi.fn(), onRestore = vi.fn();
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><DesignLibrary mode="import" catalogue={{
    section:{label:'Section',holds:true,fields:{},versions:[1]},
    heading:{label:'Heading',holds:false,fields:{text:{kind:'text',label:'Heading'}},versions:[1]},
    button:{label:'Button',holds:false,fields:{href:{kind:'link',label:'Link'}},versions:[1]},
  }} pageKey="about" initialName="About" canSave onClose={vi.fn()} onAdd={vi.fn()} onInsert={vi.fn()} onTry={onTry}
    onRestore={onRestore} makeFile={()=>({format:'sniffspace-layout',version:1,name:'Empty',sections:[]})}/></QueryClientProvider>);
  const input = screen.getByLabelText('Import layout file');
  const upload = (data: unknown) => fireEvent.change(input,{target:{files:[{size:100,name:'Page.json',text:async()=>JSON.stringify(data)}]}});
  return { upload, onTry, onRestore };
}

it('clears the previous replacement when a different file is invalid', async () => {
  const {upload, onRestore} = mount();
  upload({...layout,native:{key:'about',fields:{},design}});
  expect(await screen.findByRole('button',{name:/Replace this draft/})).toBeEnabled();
  upload({});
  await screen.findByRole('alert');
  expect(screen.queryByRole('button',{name:/Replace this draft/})).toBeNull();
  expect(onRestore).not.toHaveBeenCalled();
});

it.each([
  ['missing section wrapper', {...layout,sections:[{id:'text',type:'heading',v:1}]}],
  ['duplicate layer', {...layout,sections:[section,section]}],
  ['invalid draft structure', {...layout,native:{key:'about',fields:{},design:{...design,hidden:null}}}],
  ['invalid layer name', {...layout,native:{key:'about',fields:{},design:{...design,names:{one:{}}}}}],
  ['invalid placement', {...layout,native:{key:'about',fields:{},design:{...design,order:['one','one']}}}],
  ['unknown parent', {...layout,sections:[{...section,type:'missing'}]}],
  ['unsupported address', {...layout,sections:[{...section,blocks:[{id:'go',type:'button',v:1,props:{href:'unsupported:address'}}]}]}],
  ['unexpected field type', {...layout,sections:[{...section,blocks:[{id:'title',type:'heading',v:1,props:{text:{}}}]}]}],
] as const)('keeps the existing layout when an import has an %s', async (_,data) => {
  const {upload, onTry} = mount();
  upload(data);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.queryByRole('button',{name:/Replace this draft/})).toBeNull();
  expect(onTry).not.toHaveBeenCalled();
});

it('identifies the chosen file, confirms before replacing and supports cancelling', async () => {
  const {upload, onRestore} = mount();
  upload({...layout, native:{key:'about', fields:{}, design}});
  const replace = await screen.findByRole('button',{name:/Replace this draft/});
  expect(screen.getByText('Page.json')).toBeVisible();
  expect(screen.getByText('Choose another file')).toBeVisible();
  fireEvent.click(replace);
  expect(onRestore).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  expect(onRestore).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:/Replace this draft/}));
  fireEvent.click(screen.getByRole('button',{name:'Replace draft'}));
  expect(onRestore).toHaveBeenCalledTimes(1);
});
