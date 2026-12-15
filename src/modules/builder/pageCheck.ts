import { ApiError } from '@/lib/http';
import type { BlockField, Catalogue } from './api';
import { validAddress } from './linkAddress';
import type { BuilderContent, Layer } from './layers';

export interface PageProblem { id: string; message: string }
export interface PageCheck { errors: PageProblem[]; warnings: PageProblem[] }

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
  const plain = words.replace(/<[^>]*>/g, ' ').replace(/\S*(?:[@/\\_]|\.[a-z])\S*/gi, ' ');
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
