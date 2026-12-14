import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const visitorRoot = process.env.SNIFFSPACE_VISITOR_SOURCE || resolve(process.cwd(), '../../sniffspace-stage/sniff-react');
const hoverModule = resolve(visitorRoot, 'lib/builder/canvas-hover.ts');
type Hover = { select(target: HTMLElement | null): void; dispose(): void };
type Watch = (doc: Document, tools: () => HTMLElement, resolveTarget: (element: Element) => HTMLElement | null,
  key: (target: HTMLElement) => string, show: (target: HTMLElement | null) => void) => Hover;
let watchCanvasHover: Watch;

const mounted: Array<() => void> = [];
afterEach(() => {
  mounted.forEach(dispose => dispose());
  mounted.length = 0;
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** Sets up neighbouring edit targets and a toolbar outside their DOM tree. */
function fixture() {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="section"><span id="picture"><i></i></span><span id="word"></span></div><div id="tools"><button>Edit</button></div>';
  const tools = document.getElementById('tools')!;
  const visible: Array<string | null> = [];
  const hover = watchCanvasHover(document, () => tools, el => el.closest<HTMLElement>('#picture,#word,#section'), el => el.id, el => visible.push(el?.id ?? null));
  mounted.push(hover.dispose);
  const move = (selector: string, type = 'pointermove') => document.querySelector(selector)!.dispatchEvent(new MouseEvent(type, { bubbles:true }));
  return {move, visible, hover};
}

describe.skipIf(!existsSync(hoverModule))('visitor integration: moving between content and the canvas toolbar', () => {
  beforeAll(() => {
    ({ watchCanvasHover } = createRequire(import.meta.url)(hoverModule) as { watchCanvasHover: Watch });
  });
  it('keeps the original selection on the way across a neighbouring layer to its toolbar', () => {
    const {move,visible} = fixture();
    move('#picture i');
    move('#section'); vi.advanceTimersByTime(50);
    move('#tools button'); vi.advanceTimersByTime(400);
    move('#tools'); move('#picture'); vi.runAllTimers();
    expect(visible).toEqual(['picture']);
  });
  it('switches once to the intended neighbouring field and ignores layout-generated hover events', () => {
    const {move,visible} = fixture();
    move('#picture'); move('#word');
    for(let i=0;i<6;i++){vi.advanceTimersByTime(30);move('#word');}
    move('#picture','pointerover'); vi.runAllTimers();
    expect(visible).toEqual(['picture','word']);
    move('body'); vi.runAllTimers();
    expect(visible).toEqual(['picture','word',null]);
  });
  it('preserves a slow diagonal crossing to the buttons over neighbouring content', () => {
    const { visible } = fixture();
    const bar = document.getElementById('tools')!;
    vi.spyOn(bar,'getBoundingClientRect').mockReturnValue(new DOMRect(200,50,100,52));
    const move = (s:string,x:number,y:number) => document.querySelector(s)!.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientX:x,clientY:y}));
    move('#picture',30,153);
    for(let step=1;step<10;step++) {
      move('#section',30+step*18,153-step*6);
      vi.advanceTimersByTime(45);
    }
    move('#tools button',204,98); vi.runAllTimers();
    expect(visible).toEqual(['picture']);
    move('#word',20,270); vi.runAllTimers();
    expect(visible).toEqual(['picture','word']);
  });

  it('respects an explicit click and cancels pending work on disposal', () => {
    const {move,visible,hover} = fixture();
    move('#picture'); move('#word'); hover.select(document.getElementById('section')!);
    vi.runAllTimers(); move('#word'); hover.dispose(); vi.runAllTimers();
    expect(visible).toEqual(['picture','section']);
  });
});
