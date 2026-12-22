import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/* Client, 22 Dec 2026: the fee a guest pays per booking is called "Guest processing fee" on every screen of the
   admin, so nobody reads it as a fee SniffSpace pays to a payment provider. */

/**
 * Lists every source file under a folder.
 *
 * @param {string} folder - The folder to walk.
 * @returns {string[]} The files' paths.
 */
function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

it('no screen says "Processing fee" without saying whose fee it is', () => {
  const found: string[] = [];
  for (const path of files(join(process.cwd(), 'src'))) {
    readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
      if (/(?<!guest )(?<!guest proc\. )processing fees?/i.test(line) || /(?<!Guest )Proc\. fees/.test(line)) found.push(`${path.replace(process.cwd(), '')}:${index + 1}`);
    });
  }
  expect(found).toEqual([]);
});
