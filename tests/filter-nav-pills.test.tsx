import { render, screen } from '@testing-library/react';
import { beforeAll, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/components/common/FilterNav.module.css', 'utf8');

// Resolve the design tokens used in the assertions because jsdom has no loaded application theme.
const stylesheet = css.replaceAll('var(--radius-pill)', '999px')
  .replaceAll('var(--admin-bank)', '#085041')
  .replaceAll('var(--color-text-on-brand)', 'white')
  .replaceAll('var(--color-bg-surface)', 'white');

beforeAll(() => {
  const rules = document.createElement('style');
  rules.textContent = stylesheet;
  document.head.append(rules);
  return () => rules.remove();
});

it.each(['aria-checked', 'aria-current', 'aria-selected', 'aria-pressed'])('distinguishes a selected %s pill even alongside another count', attribute => {
  const Choice = attribute === 'aria-current' ? 'a' : 'button';
  const selection = { [attribute]: attribute === 'aria-current' ? 'page' : 'true' };
  const groupRole = attribute === 'aria-checked' ? 'radiogroup' : attribute === 'aria-selected' ? 'tablist' : 'group';
  const role = attribute === 'aria-checked' ? 'radio' : attribute === 'aria-selected' ? 'tab' : undefined;
  render(
    <div className="group" role={groupRole} aria-label="Status">
      <Choice {...selection} role={role}>Current<span>4</span></Choice>
      <Choice role={role}>Other<span>1,234,567</span></Choice>
    </div>,
  );
  const selected = screen.getByText('Current');
  const other = screen.getByText('Other');
  expect(getComputedStyle(selected).backgroundColor).toBe('rgb(8, 80, 65)');
  expect(getComputedStyle(other).backgroundColor).not.toBe(getComputedStyle(selected).backgroundColor);
  expect(getComputedStyle(other).borderRadius).toBe('999px');
  expect(getComputedStyle(selected).borderRadius).toBe('999px');
  expect(getComputedStyle(other.parentElement!).flexWrap).toBe('wrap');
  expect(getComputedStyle(screen.getByText('1,234,567')).maxWidth).toBe('100%');
});
