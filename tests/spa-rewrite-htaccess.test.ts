import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * public/.htaccess sends every non-file path of the admin to its index.html so react-router
 * can open deep links such as /auth/callback (the way back from the SniffSpace sign-in page).
 * The admin is deployed in a sub-folder on staging (/sniff-admin-react/), so the fallback must
 * stay inside the folder the file sits in: "RewriteBase /" sent /sniff-admin-react/auth/callback
 * to the domain's own /index.html ("Sniffspace - Technical Update").
 */
const htaccess = readFileSync(resolve(__dirname, '../public/.htaccess'), 'utf8')
  .split(/\r?\n/)
  .filter((line) => !/^\s*#/.test(line))
  .join('\n');

describe('SPA rewrite (public/.htaccess)', () => {
  it('does not pin the fallback to the domain root', () => {
    expect(htaccess).not.toMatch(/^\s*RewriteBase\s+\/\s*$/m);
  });

  it('falls back to the index.html next to it, by a relative path', () => {
    expect(htaccess).toMatch(/^\s*RewriteRule\s+\^\s+index\.html\s+\[L\]\s*$/m);
  });

  it('still serves real files and folders as they are', () => {
    expect(htaccess).toMatch(/RewriteCond %\{REQUEST_FILENAME\} -f \[OR\]\s*\n\s*RewriteCond %\{REQUEST_FILENAME\} -d\s*\n\s*RewriteRule \^ - \[L\]/);
  });
});
