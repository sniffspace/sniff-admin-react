import { ApiError } from '@/lib/http';
import type { BlockField, Catalogue, PublishAnswer } from './api';
import { linkAddress, validAddress } from './linkAddress';
import type { BuilderContent, Layer } from './layers';

export interface PageProblem { id: string; message: string }
export interface PageCheck { errors: PageProblem[]; warnings: PageProblem[] }
export interface SiteLink { id: string; address: string }

// The server's own limits (builder.content.js), so a page that is too large is named here first.
const MB = 1024 * 1024;
const MAX_SECTION_BYTES = 4 * MB;
const MAX_PAGE_BYTES = 12 * MB;
const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
// Rounded up, so a section just over the limit never reads as "4 MB of 4 MB".
const megabytes = (bytes: number) => (Math.ceil(bytes / MB * 10) / 10).toFixed(1);

// American spellings an editor is likely to type, with the spelling this site uses.
const SPELLING: Record<string, string> = {
  color: 'colour', colors: 'colours', favorite: 'favourite', favorites: 'favourites', neighbor: 'neighbour', neighbors: 'neighbours',
  neighborhood: 'neighbourhood', neighborhoods: 'neighbourhoods', behavior: 'behaviour', behaviors: 'behaviours', center: 'centre', centers: 'centres',
  organize: 'organise', organized: 'organised', organization: 'organisation', organizations: 'organisations', personalize: 'personalise',
  personalized: 'personalised', recognize: 'recognise', recognized: 'recognised', socialize: 'socialise', socializing: 'socialising',
  apologize: 'apologise', canceled: 'cancelled', canceling: 'cancelling', traveling: 'travelling', traveler: 'traveller', travelers: 'travellers',
  honor: 'honour', flavor: 'flavour', odor: 'odour', harbor: 'harbour', meter: 'metre', meters: 'metres', gray: 'grey',
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isEmpty = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && !value.trim());

/**
 * Finds the block that a server error path points to.
 *
 * @param content - The document that was sent.
 * @param path - For example `sections[0].blocks[2].props.text`.
 * @returns The innermost block on that path.
 */
export function blockAt(content: BuilderContent, path: string): Layer | undefined {
  let nodes: Layer[] | undefined = content.sections;
  let found: Layer | undefined;
  const match = /^sections\[\d+\](?:\.blocks\[\d+\])*/.exec(path);
  for (const step of match?.[0].matchAll(/\[(\d+)\]/g) ?? []) {
    found = nodes?.[Number(step[1])];
    if (!found) return undefined;
    nodes = found.blocks;
  }
  return found;
}

/**
 * Lists every block the server refused, so each one can be opened and corrected.
 *
 * @param failure - The failed save or publish.
 * @param content - The document that was sent.
 * @returns One entry for each problem, or an empty list for any other failure.
 */
export function refusedBlocks(failure: unknown, content: BuilderContent): PageProblem[] {
  if (!(failure instanceof ApiError) || failure.type !== 'blocks_invalid' || !isRecord(failure.body) || !isRecord(failure.body.data)) return [];
  const errors = failure.body.data.errors;
  return Array.isArray(errors) ? errors.filter(isRecord).map(error => ({
    id: blockAt(content, String(error.path ?? ''))?.id ?? '', message: String(error.message ?? failure.message),
  })) : [];
}

/** Finds American spellings in visible words, ignoring addresses. */
function spelling(words: string): string[] {
  // Word by word: one expression over the whole text took minutes on a long run without spaces.
  const plain = words.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(word => !/[@/\\_]|\.[a-z]/i.test(word)).join(' ');
  return [...new Set(plain.match(/[A-Za-z]+/g) ?? [])].filter(word => Object.hasOwn(SPELLING, word.toLowerCase()));
}

/**
 * Checks a page before publishing. Errors are rules the server also enforces; warnings are advice.
 *
 * @param content - The page as it stands in the editor.
 * @param catalogue - The fields of each block.
 * @param whole - False for a part of a page, whose headings belong to the page around it.
 * @returns What stops the page from being published, and what is worth a second look.
 */
export function checkPage(content: BuilderContent, catalogue: Catalogue, whole = true): PageCheck {
  const errors: PageProblem[] = [];
  const warnings: PageProblem[] = [];
  const headings: { id: string; level: number }[] = [];
  const fields = (node: Layer, name: string, specs: Record<string, BlockField>, values: Record<string, unknown>) => {
    for (const [key, spec] of Object.entries(specs)) {
      const value = values[key];
      if (spec.required && isEmpty(value) && !(spec.unless && values[spec.unless] === true)) errors.push({ id: node.id, message: `${name}: enter ${spec.label}.` });
      else if (spec.kind === 'text' && typeof value === 'string' && /[<>]/.test(value)) errors.push({ id: node.id, message: `${name}: ${spec.label} can't contain the < or > characters.` });
      else if (spec.kind === 'link' && typeof value === 'string' && !validAddress(value)) errors.push({ id: node.id, message: `${name}: check ${spec.label}.` });
      else if (key === 'alt' && !spec.required && isEmpty(value)) warnings.push({ id: node.id, message: `${name}: add a description for people who can't see the picture.` });
      if ((spec.kind === 'text' || spec.kind === 'rich') && typeof value === 'string') {
        for (const word of spelling(value)) warnings.push({ id: node.id, message: `${name}: "${word}" is the American spelling. This site uses "${SPELLING[word.toLowerCase()]}".` });
      }
      if (spec.kind === 'items' && spec.fields && Array.isArray(value)) value.filter(isRecord).forEach(item => fields(node, name, spec.fields!, item));
    }
  };
  const visit = (nodes: Layer[]) => nodes.forEach(node => {
    const spec = Object.hasOwn(catalogue, node.type) ? catalogue[node.type] : undefined;
    const values = node.props ?? {};
    if (spec) fields(node, spec.label, spec.fields, values);
    if (node.type === 'heading') headings.push({ id: node.id, level: typeof values.level === 'number' ? values.level : 2 });
    visit(node.blocks ?? []);
  });
  visit(content.sections);
  content.sections.forEach((section, index) => {
    const bytes = bytesOf(section);
    if (bytes > MAX_SECTION_BYTES) errors.push({ id: section.id, message: `Section ${index + 1} is ${megabytes(bytes)} MB and a section can be up to 4 MB. Split it into two sections.` });
  });
  const size = bytesOf(content);
  if (size > MAX_PAGE_BYTES) errors.push({ id: '', message: `This page is ${megabytes(size)} MB and a page can be up to 12 MB. Move some sections to another page.` });
  if (!whole) return { errors, warnings };
  const main = headings.filter(item => item.level === 1);
  if (headings.length && !main.length) warnings.push({ id: headings[0]!.id, message: 'This page has no main heading. Set one heading to level 1.' });
  if (main.length > 1) warnings.push({ id: main[1]!.id, message: `This page has ${main.length} main headings. Keep one at level 1.` });
  headings.forEach((item, index) => {
    const before = headings[index - 1];
    if (before && item.level > before.level + 1) warnings.push({ id: item.id, message: `A heading jumps from level ${before.level} to level ${item.level}. Use level ${before.level + 1}.` });
  });
  return { errors, warnings };
}

/**
 * Lists the page's links to this site, so the server can say which ones visitors could not open.
 *
 * @param content - The page as it stands in the editor.
 * @param catalogue - The fields of each block.
 * @returns Each block's links, once for each address.
 */
export function siteLinks(content: BuilderContent, catalogue: Catalogue): SiteLink[] {
  const found = new Map<string, SiteLink>();
  const add = (id: string, raw: string) => {
    const address = linkAddress(raw);
    if (address.startsWith('/') && !address.startsWith('//')) found.set(id + ' ' + address, { id, address });
  };
  const fields = (id: string, specs: Record<string, BlockField>, values: Record<string, unknown>) => {
    for (const [key, spec] of Object.entries(specs)) {
      const value = values[key];
      if (spec.kind === 'link' && typeof value === 'string') add(id, value);
      if (spec.kind === 'rich' && typeof value === 'string') for (const match of value.matchAll(/\shref="([^"]*)"/gi)) add(id, match[1]!);
      if (spec.kind === 'items' && spec.fields && Array.isArray(value)) value.filter(isRecord).forEach(item => fields(id, spec.fields!, item));
    }
  };
  const visit = (nodes: Layer[]) => nodes.forEach(node => {
    if (Object.hasOwn(catalogue, node.type)) fields(node.id, catalogue[node.type]!.fields, node.props ?? {});
    visit(node.blocks ?? []);
  });
  visit(content.sections);
  return [...found.values()];
}

/**
 * Turns the server's answer into problems. Only a link to a page in the bin stops publishing: the server
 * cannot be certain about any other address, so those are advice.
 *
 * @param answer - What the server found.
 * @param links - The links that were sent, with the block each one is in.
 * @returns What stops the page from being published, and what is worth a second look.
 */
export function serverProblems({ links: found, seo }: PublishAnswer, links: SiteLink[]): PageCheck {
  const errors: PageProblem[] = [];
  const warnings: PageProblem[] = [];
  for (const { address, problem, name } of found) {
    const message = problem === 'bin' ? `A link goes to "${name}" (${address}), which is in the bin. Change the link, or restore that page.`
      : problem === 'unpublished' ? `A link goes to "${name}" (${address}), which is not published yet.`
        : `No page was found at ${address}. Check this link.`;
    for (const link of links) if (link.address === address) (problem === 'bin' ? errors : warnings).push({ id: link.id, message });
  }
  if (!seo.title) warnings.push({ id: '', message: 'This page has no title for search results. Add one in SEO.' });
  if (!seo.description) warnings.push({ id: '', message: 'This page has no description for search results. Add one in SEO.' });
  if (seo.same_title.length) warnings.push({ id: '', message: `The search title is also used by ${new Intl.ListFormat('en-AU').format(seo.same_title)}. Give each page its own title.` });
  return { errors, warnings };
}
