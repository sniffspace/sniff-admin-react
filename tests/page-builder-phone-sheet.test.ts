import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/* BUG-3415: on a phone the builder's Properties form is a sheet fixed to the foot of the screen. The page's
   "Scroll down / Back to top" cue (CHANGE-3340) is fixed there too and drawn above it, so it sat on the
   sheet's last buttons ("Numbered list" at 390 px), and no scrolling of the sheet could move them out from
   under it. jsdom draws no layout, so these read the rule and the hook it relies on; the measurement in a
   browser is in the log entry. */
const read = (path: string) => readFileSync(resolve(__dirname, path), 'utf8');
const css = read('../src/modules/app-pages/PageBuilder.module.css');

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
const HIDE_CUE = /:global\(\.app-shell\):has\(\.propsOpen\)\s+:global\(\[data-scroll-control='page'\]\)\s*\{\s*visibility:\s*hidden;\s*\}/;

describe('Pages builder on a phone', () => {
  it('hides the page scroll cue while the Properties sheet is open, so it never covers the sheet', () => {
    expect(mediaBlock(css, '(max-width: 760px)')).toMatch(HIDE_CUE);
  });

  it('hides it only at phone width, where Properties is a sheet; wider, it is a column the cue never covers', () => {
    const phone = mediaBlock(css, '(max-width: 760px)');
    expect(css.replace(phone, '')).not.toMatch(/data-scroll-control/);
  });

  it('the cue is the one that answers to that hook, and the sheet is the one the open class shows', () => {
    expect(read('../src/components/common/PageCue.tsx')).toMatch(/<ScrollCue scope="page"/);
    expect(read('../src/components/common/ScrollCue.tsx')).toMatch(/data-scroll-control=\{scope\}/);
    expect(mediaBlock(css, '(max-width: 760px)')).toMatch(/\.propsOpen \.properties \{\s*display: flex;/);
  });
  // CHANGE-3417: a finger gets the admin's 44 px everywhere in the builder; a mouse keeps the desktop sizes.
  it('on a touch screen every builder control is at least 44 px; with a mouse the sizes stay as they were', () => {
    const touch = mediaBlock(css, '(pointer: coarse)');
    expect(touch).toMatch(/\.topBar a\[href\],\s*\.topBar button,\s*\.properties button \{\s*min-height: 44px;/);
    const shared = read('../src/modules/app-pages/AppPages.module.css');
    expect(mediaBlock(shared, '(pointer: coarse)')).toMatch(/\.tool \{\s*width: 44px;\s*height: 44px;/);
    expect(shared.replace(mediaBlock(shared, '(pointer: coarse)'), '')).toMatch(/\.tool \{[^}]*width: 36px;\s*height: 36px;/);
  });
});
