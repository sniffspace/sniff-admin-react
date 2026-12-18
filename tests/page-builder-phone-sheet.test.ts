import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/* BUG-3415: the page's "Scroll down / Back to top" cue (CHANGE-3340) is fixed to the foot of the screen and
   sat on the last buttons of the builder's phone sheet. The builder is a screen of its own now, so the cue is
   out of sight for as long as that screen is open, at every width. jsdom draws no layout, so these read the
   rules and the hooks they rely on; the measurement in a browser is in the log entry. */
const read = (path: string) => readFileSync(resolve(__dirname, path), 'utf8').replaceAll('\r\n', '\n');
const studio = read('../src/modules/builder/Studio.module.css');
const sheet = read('../src/modules/builder/EditorPopover.module.css');

/**
 * Returns the body of the first `@media` block whose condition is the one given.
 *
 * @param {string} source - The stylesheet.
 * @param {string} condition - The condition, e.g. `(max-width: 760px)`.
 * @returns {string} The text between its braces, or an empty string when there is no such block.
 */
const mediaBlock = (source: string, condition: string): string => {
  const start = source.indexOf(`@media ${condition} {`);
  if (start < 0) return '';
  let depth = 0;
  for (let at = source.indexOf('{', start); at < source.length; at += 1) {
    if (source[at] === '{') depth += 1;
    if (source[at] === '}') depth -= 1;
    if (depth === 0) return source.slice(source.indexOf('{', start) + 1, at);
  }
  return '';
};

describe('Pages builder on a phone', () => {
  it('keeps the page scroll cue out of the editing screen, so it never covers a tool', () => {
    const outside = studio.slice(0, studio.indexOf('@media (max-width: 760px)'));
    expect(outside).toMatch(/:global\(\.app-shell\):has\(\.studio\) :global\(\[data-scroll-control='page'\]\) \{ visibility: hidden; \}/);
    expect(read('../src/components/common/PageCue.tsx')).toMatch(/<ScrollCue scope="page"/);
    expect(read('../src/components/common/ScrollCue.tsx')).toMatch(/data-scroll-control=\{scope\}/);
  });

  it('opens a tool as a sheet from the foot of the phone, above the bar that switches panels', () => {
    expect(mediaBlock(sheet, '(max-width: 760px)')).toMatch(/\.panel \{ position: fixed; inset: auto 0 0; z-index: 3; max-height: 64dvh;/);
    expect(sheet.replace(mediaBlock(sheet, '(max-width: 760px)'), '')).not.toMatch(/position: fixed/);
  });

  it('shows one set of tabs on a phone: the bar at the foot, not the strip over the panel as well', () => {
    expect(mediaBlock(studio, '(max-width: 760px)')).toMatch(/\.tabs\.twin \{ display: none; \}/);
    expect(mediaBlock(studio, '(max-width: 760px)')).toMatch(/\.panes \{ flex: none; display: flex;/);
  });

  // CHANGE-3417: a finger gets the admin's 44 px everywhere in the builder; a mouse keeps the desktop sizes.
  it('on a touch screen every builder control is at least 44 px; with a mouse the sizes stay as they were', () => {
    expect(mediaBlock(studio, '(pointer: coarse)')).toMatch(/\.back, \.panelSwitch, \.iconButton \{ width: 44px; height: 44px; \}/);
    expect(mediaBlock(studio, '(pointer: coarse)')).toMatch(/\.bar :is\(button, a\), \.versions button \{ min-height: 44px; \}/);
    expect(mediaBlock(read('../src/modules/builder/BlockFields.module.css'), '(pointer: coarse)')).toMatch(/\.itemTools button \{ width: 44px; height: 44px; \}/);
    expect(mediaBlock(read('../src/modules/builder/Layers.module.css'), '(pointer: coarse)')).toMatch(/\.act \{ width: 44px; height: 44px; \}/);
    const shared = read('../src/modules/app-pages/AppPages.module.css');
    expect(mediaBlock(shared, '(pointer: coarse)')).toMatch(/\.tool \{\s*width: 44px;\s*height: 44px;/);
    expect(shared.replace(mediaBlock(shared, '(pointer: coarse)'), '')).toMatch(/\.tool \{[^}]*width: 36px;\s*height: 36px;/);
  });
});
