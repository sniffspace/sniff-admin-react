/**
 * Rejects whitespace, control codes and ambiguous URL delimiters.
 *
 * @param value - The trimmed link supplied by the editor.
 * @returns Whether the address needs correction.
 */
const unsafeCharacters = (value:string) => /[\s\\<>]/.test(value) || Array.from(value).some(char=>char.charCodeAt(0)<32 || char.charCodeAt(0)===127);

/**
 * Normalises addresses pasted into the block editor without accepting script URLs.
 *
 * @param raw - Editor input, which can be a copied local address or a web domain.
 * @returns A safe candidate for validation or the trimmed text for correction.
 */
export function linkAddress(raw:string) {
  const input = raw.trim();
  if (!input || unsafeCharacters(input)) return input;
  if (/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(input)) {
    try {
      const url = new URL(input);
      return url.pathname + url.search + url.hash;
    } catch { return input; }
  }
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]|$)/i.test(input)) return 'https://' + input;
  if (/^[a-z0-9]+(?:[-/][a-z0-9]+)*(?:\/)?(?:[?#].*)?$/i.test(input)) return '/' + input;
  return input;
}

/**
 * Checks the address forms supported by the visitor renderer.
 *
 * @param value - Link address or empty optional field.
 * @returns Whether the editor can send this address for server validation.
 */
export function validAddress(value:string) {
  const link = linkAddress(value);
  if (!link) return true;
  if (link.length>2000 || unsafeCharacters(link)) return false;
  if (link.startsWith('/')) return !link.startsWith('//');
  if (/^#[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(link)) return true;
  if (/^(?:mailto:[^@:/?#]+@[^@:/?#]+\.[^@:/?#]+|tel:\+?[0-9()-]{3,20})$/i.test(link)) return true;
  if (!/^https:\/\/[^/]/i.test(link)) return false;
  try {
    const url = new URL(link);
    return !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}
