import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PageCanvas } from '@/modules/app-pages/PageCanvas';
import { DESIGN_PATH } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';

it('marks the selected nested block without leaving the page heading selected', () => {
  const page = { key:'about', name:'About', page_fields:[], sections:[], builder_layout:{} } as unknown as AppPage;
  const values = { [DESIGN_PATH]:JSON.stringify({version:1,order:['container'],names:{},styles:{},hidden:[],blocks:[
    {id:'container',type:'section',v:1,blocks:['First','Middle'].map(id=>({id,type:'heading',v:1,props:{text:id}}))},
  ]}) };
  const view = (selectedBlock:string) => <PageCanvas page={page} device="phone" pictureUrl={()=>null}
    onSelect={vi.fn()} selection={{kind:'page'}} selectedBlock={selectedBlock} values={values} onBlock={vi.fn()} />;
  const { rerender } = render(view('Middle'));
  expect(screen.getByRole('button', {name:'Edit Middle'})).toHaveAttribute('aria-current','true');
  expect(screen.getByRole('button', {name:'Page settings'})).toHaveAttribute('aria-pressed','false');
  rerender(view('First'));
  expect(screen.getByRole('button', {name:'Edit Middle'})).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('button', {name:'Edit First'})).toHaveAttribute('aria-current','true');
  rerender(view(''));
  expect(screen.getByRole('button', {name:'Page settings'})).toHaveAttribute('aria-pressed','true');
});
