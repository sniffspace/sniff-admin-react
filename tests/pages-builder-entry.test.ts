import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { MODULES } from '../src/data/modules';

const source = (name: string) => readFileSync(resolve('src', name), 'utf8');

it('uses Pages as the single navigation and edit destination for original and new pages', () => {
  expect(MODULES.some((item) => item.path === '/marketing/pages')).toBe(true);
  expect(MODULES.some((item) => item.path.includes('page-builder'))).toBe(false);
  expect(source('modules/index.ts')).not.toContain("path: 'marketing/page-builder");
  expect(source('modules/builder/api.ts')).toContain("builderPath = '/marketing/pages'");
  expect(source('modules/app-pages/AppPagesPage.tsx')).toContain('New page');
});
