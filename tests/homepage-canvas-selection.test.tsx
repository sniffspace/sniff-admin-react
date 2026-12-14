import { describe, expect, it } from 'vitest';
import { selectionOfPath } from '../src/modules/app-pages/pageParts';
import type { AppPage } from '../src/modules/app-pages/api';
import { liveTargets } from '../src/modules/app-pages/liveTargets';

const label = 'page/managed_content/text/search_title/value';
const seo = 'page/managed_content/text/seo_description/value';
const page = { key:'home', sections:[], page_fields:[{path:label,kind:'text'}, {path:seo,kind:'text'}] } as unknown as AppPage;
describe('selecting wording on the homepage', () => {
  it('opens only the displayed field', () => {
    expect(selectionOfPath(page, {}, label)).toEqual({kind:'field', section:'', path:label});
    expect(selectionOfPath(page, {}, 'page/unknown')).toBeNull();
  });
  it('keeps search metadata out of canvas field matching', () => {
    expect(liveTargets(page,{[label]:'Find a space',[seo]:'Find a space'}).map(t=>t.path)).toEqual([label]);
  });
});
