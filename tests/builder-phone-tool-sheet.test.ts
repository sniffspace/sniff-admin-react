import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

/* On a phone the editor shows the page or the Layers panel, never both. A tool opened over the page (Add block,
   SEO, a block's settings) used to bring the hidden Layers panel back on top of the page: two rules of equal
   weight decided the panel's visibility and the later one won. jsdom draws no layout, so this works out which
   rule wins, the way a browser does; the measurement in a browser is in the log entry. */
const studio = readFileSync(resolve(__dirname, '../src/modules/builder/Studio.module.css'), 'utf8').replaceAll('\r\n', '\n')
  .replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule { selector: string; visibility: string; order: number }
interface State { pane: 'canvas' | 'side'; tool: boolean; panel: 'open' | 'closed' }

/**
 * Lists every rule that sets the side panel's visibility on a phone, in the order a browser reads them.
 *
 * @returns The rules outside any media query, then those of the phone block.
 */
function sideRules(): Rule[] {
  let outside = '';
  let phone = '';
  for (let at = 0; at < studio.length;) {
    const media = studio.indexOf('@media', at);
    if (media < 0) { outside += studio.slice(at); break; }
    outside += studio.slice(at, media);
    const open = studio.indexOf('{', media);
    let end = open;
    for (let depth = 0; end < studio.length; end += 1) {
      if (studio[end] === '{') depth += 1;
      if (studio[end] === '}') depth -= 1;
      if (depth === 0) break;
    }
    // Every other media block is left out: none of them sets the panel's visibility, which the last test pins.
    if (studio.slice(media, open).trim() === '@media (max-width: 760px)') phone = studio.slice(open + 1, end);
    at = end + 1;
  }
  const rules: Rule[] = [];
  for (const text of [outside, phone]) {
    for (const match of text.matchAll(/(?:^|\n)\s*([^{}@\n]+)\{([^}]*)\}/g)) {
      const visibility = /visibility:\s*([a-z]+)/.exec(match[2]!)?.[1];
      if (!visibility) continue;
      for (const selector of match[1]!.split(',').map(part => part.trim())) {
        if (/\.side$/.test(selector)) rules.push({ selector, visibility, order: rules.length });
      }
    }
  }
  return rules;
}

/** Counts the classes, attributes and the heaviest argument of :has() and :not(), as specificity does. */
const weight = (selector: string) => (selector.match(/\.[a-z]|\[/gi) ?? []).length;

/**
 * Says whether a rule applies to the work area in one state.
 *
 * @param selector - The rule's selector.
 * @param state - The pane shown, whether a tool is open and whether the panel is closed.
 * @returns True when every condition the selector names holds.
 */
function applies(selector: string, state: State): boolean {
  const pane = /\[data-pane='(\w+)'\]/.exec(selector)?.[1];
  const panel = /\[data-panel='(\w+)'\]/.exec(selector)?.[1];
  if (pane && pane !== state.pane) return false;
  if (panel && panel !== state.panel) return false;
  if (selector.includes(':not(:has(> .dock > *))')) return !state.tool;
  if (selector.includes(':has(> .dock > *)')) return state.tool;
  return true;
}

/**
 * Works out the side panel's visibility on a phone the way the cascade does.
 *
 * @param state - The pane shown, whether a tool is open and whether the panel is closed.
 * @returns The winning value, with `inherit` read as visible because the work area itself is always shown.
 */
function sideVisibility(state: State): string {
  const winner = sideRules().filter(rule => applies(rule.selector, state))
    .sort((a, b) => weight(a.selector) - weight(b.selector) || a.order - b.order).at(-1);
  return !winner || winner.visibility === 'inherit' ? 'visible' : winner.visibility;
}

it('reads every rule that decides the side panel on a phone, the desktop ones included', () => {
  const selectors = sideRules().map(rule => rule.selector);
  expect(selectors).toHaveLength(5);
  expect(selectors).toEqual(expect.arrayContaining([
    ".work[data-panel='closed'] .side", '.work:has(> .dock > *) > .side',
    ".work[data-pane='canvas'] > .side", ".work[data-pane='side'] > .side",
  ]));
  // A visibility rule for the panel anywhere else would be one this test does not weigh.
  expect((studio.match(/\.side\s*\{[^}]*visibility/g) ?? [])).toHaveLength(5);
});

it.each([
  { tool: false, panel: 'open' as const }, { tool: true, panel: 'open' as const },
  { tool: false, panel: 'closed' as const }, { tool: true, panel: 'closed' as const },
])('keeps the Layers panel out of sight while a phone shows the page (tool open: $tool, panel: $panel)', ({ tool, panel }) => {
  expect(sideVisibility({ pane: 'canvas', tool, panel })).toBe('hidden');
});

it.each([
  { tool: false, panel: 'open' as const }, { tool: true, panel: 'open' as const },
  { tool: false, panel: 'closed' as const }, { tool: true, panel: 'closed' as const },
])('shows the Layers panel while a phone shows it, under an open tool sheet as well (tool open: $tool, panel: $panel)', ({ tool, panel }) => {
  expect(sideVisibility({ pane: 'side', tool, panel })).toBe('visible');
});
