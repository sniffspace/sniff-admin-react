import {makeLayer} from '../app-pages/nativeDesign';
import type {Layer} from './layers';

export const sectionStructures = [
  { id: 'one', name: 'One column', widths: [1] },
  { id: 'two', name: 'Two equal columns', widths: [1, 1] },
  { id: 'three', name: 'Three equal columns', widths: [1, 1, 1] },
  { id: 'four', name: 'Four equal columns', widths: [1, 1, 1, 1] },
  { id: 'narrow-left', name: 'Narrow left column', widths: [1, 2] },
  { id: 'wide-left', name: 'Wide left column', widths: [2, 1] },
] as const;

/** Builds independently editable columns with fresh identifiers for the selected structure. */
export function makeStructure(id: string): Layer | undefined {
  const choice = sectionStructures.find(item => item.id === id);
  if (!choice) return undefined;
  const boxes = choice.widths.map((_, index) => ({ ...makeLayer('box', true), advanced: { label: 'Column ' + (index + 1) } }));
  const row = { ...makeLayer('columns'), advanced: {label: 'Columns'}, props: {count: boxes.length, ...(id==='wide-left'||id==='narrow-left'?{split:id}:{})}, blocks: boxes };
  return { ...makeLayer('section'), advanced: {label: 'New section'}, blocks: [row] };
}
