import DOMPurify from 'dompurify';

/* The tags the app can show - the same list the server keeps (node-admin pages.html.js ALLOWED_TAGS).
   The server cleans every value before it is stored; this cleans it again before the browser draws it,
   so nothing stored or sent can ever run here. */
const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'u',
  's',
  'a',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'sup',
  'sub',
];
/* A link may go to https, http, mailto or tel, or to a page of the site ("/terms-of-service"); never "//host". */
export const ALLOWED_URI = /^(?:https?:|mailto:|tel:|\/(?!\/))/i;

/**
 * Cleans HTML from the Page manager for drawing in the admin.
 *
 * @param {string} html - HTML as the server sent it.
 * @returns {string} The same HTML with only the tags the app can show and only safe link addresses.
 */
export function cleanHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href'],
    ALLOWED_URI_REGEXP: ALLOWED_URI,
  });
}

/**
 * Whether HTML that is already cleaned holds no words, without cleaning it again.
 *
 * @param {string} clean - HTML returned by cleanHtml.
 * @returns {boolean} True when nothing would be read.
 */
function isBlankClean(clean: string): boolean {
  const box = document.createElement('div');
  box.innerHTML = clean;
  return !(box.textContent ?? '').replace(/\u00a0/g, ' ').trim();
}

/**
 * Whether HTML holds no words at all (tags, spaces and non-breaking spaces only).
 *
 * @param {string} html - HTML from the editor or the server.
 * @returns {boolean} True when nothing would be read.
 */
export function isEmptyHtml(html: string): boolean {
  return isBlankClean(cleanHtml(html));
}
