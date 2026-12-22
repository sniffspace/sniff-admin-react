import { layerName, makeLayer } from '../app-pages/nativeDesign';
import { editLayer, findLayer, parentLayer, type Layer } from './layers';

/** Where something new goes. "with" joins the content of one tab or answer, instead of making another tab. */
export type Placement = { id: string; side: 'before' | 'inside' | 'after' | 'with' };
export type InsertionTree = {
  blocks: Layer[];
  order: string[];
  slots?: Record<string, string>;
  rowSlots?: Record<string,string>;
  names?: Record<string, string>;
  hidden?: string[];
};
/** The blocks that show one of their children at a time, each under a name of its own. */
export const panelTypes = new Set(['tabs', 'accordion']);
export const endOfPage: Placement = { id: '', side: 'after' };

/**
 * Finds the top-level section containing a nested block or a placed original.
 *
 * @param tree - Current visible page structure.
 * @param point - Target selected in the canvas or Layers.
 * @returns A valid section boundary for layouts and full templates.
 */
export function sectionBoundary(tree: InsertionTree, point: Placement): Placement {
  const id = Object.keys(tree.slots ?? {}).find(key => tree.slots?.[key] === point.id) ?? point.id;
  const root = tree.blocks.find(block => block.id === id || findLayer(block.blocks ?? [], id));
  const row = root && tree.rowSlots?.[root.id] || (id.startsWith('sections/') ? id : '');
  // A card follows its original section even after that section moves into a custom container.
  const section = row ? row.split('/')[1]! : root?.id ?? id;
  const box = row && Object.keys(tree.slots ?? {}).find(key => tree.slots?.[key] === section);
  const host = box && tree.blocks.find(block => block.id === box || findLayer(block.blocks ?? [], box));
  return { id: (host && host.id) || section, side: point.side === 'before' ? 'before' : 'after' };
}

/**
 * Inserts a block at a sibling boundary, inside a container, or in its own section.
 * A built-in section can be wrapped without converting its live content to static text.
 *
 * @param tree - Document to extend without mutating the original.
 * @param additions - New blocks or sections with fresh IDs.
 * @param point - Destination chosen in the editor.
 * @param whole - Whether the additions are complete sections.
 * @returns A document with its order, placements and block structure updated together.
 */
export function insertLayers<T extends InsertionTree>(tree: T, additions: Layer[], point: Placement, whole = false): T {
  if (!additions.length) return tree;
  if (!whole && point.side === 'inside' && point.id.startsWith('sections/')) {
    const host = tree.blocks.find(layer => tree.rowSlots?.[layer.id] === point.id);
    if (host) {
      return {...tree, blocks: tree.blocks.map(layer => layer === host
        ? {...layer, blocks: [...layer.blocks ?? [], ...additions]} : layer)};
    }
    // Older clients skip the hidden wrapper instead of showing it again at the foot of the page.
    const wrapper = {...makeLayer('section'), blocks: additions};
    return {...tree, blocks: [...tree.blocks, wrapper], hidden: [...tree.hidden ?? [], wrapper.id],
      rowSlots: {...tree.rowSlots, [wrapper.id]: point.id}};
  }
  const slot = Object.keys(tree.slots ?? {}).find(key => tree.slots?.[key] === point.id);
  const id = slot ?? point.id;
  if (!whole && id && point.side === 'with') {
    const panels = parentLayer(tree.blocks, id);
    if (panels) {
      const blocks = editLayer({sections: tree.blocks}, panels.id, node => ({
        ...node,
        // A list of its own says the names stay as they are, although one of the blocks is replaced.
        props: {...node.props, labels: Array.isArray(node.props?.labels) ? [...node.props.labels] : []},
        blocks: node.blocks?.map(child => child.id !== id ? child
          : child.type === 'box' ? {...child, blocks: [...child.blocks ?? [], ...additions]}
          : {...makeLayer('box'), blocks: [child, ...additions]}),
      })).sections;
      return {...tree, blocks};
    }
  }
  if (!whole && id) {
    const inside = point.side === 'inside';
    const host = inside ? findLayer(tree.blocks, id) : parentLayer(tree.blocks, id);
    if (host && (host.blocks || ['box', 'section', 'columns', 'grid', 'accordion', 'tabs'].includes(host.type))) {
      const blocks = editLayer({sections: tree.blocks}, host.id, node => {
        const children = [...node.blocks ?? []];
        const index = inside ? children.length : children.findIndex(child => child.id === id) + Number(point.side === 'after');
        children.splice(index, 0, ...additions);
        return {...node, blocks: children};
      }).sections;
      return {...tree, blocks};
    }
    if (inside && !host && tree.order.includes(id)) {
      const box = makeLayer('box', true);
      const wrapper = {...makeLayer('section'), blocks: [box, ...additions]};
      const order = [...tree.order];
      order.splice(order.indexOf(id), 0, wrapper.id);
      return {...tree, order, blocks: [...tree.blocks, wrapper], slots: {...tree.slots, [box.id]: id}};
    }
  }
  const root = sectionBoundary(tree, point);
  const order = [...tree.order];
  const index = root.id ? order.indexOf(root.id) : -1;
  const offset = index < 0 ? (!root.id && root.side === 'before' ? 0 : order.length) : index + Number(root.side === 'after');
  const sections = whole ? additions : [{...makeLayer('section'), blocks: additions}];
  order.splice(offset, 0, ...sections.map(section => section.id));
  const byId = new Map([...tree.blocks, ...sections].map(block => [block.id, block]));
  const blocks = order.flatMap(key => byId.get(key) ?? []);
  const seen = new Set(order);
  return {...tree, order, blocks: [...blocks, ...tree.blocks.filter(node => !seen.has(node.id))]};
}

/**
 * Keeps pasted blocks under the current panel title. Explicit panel actions own the title list.
 *
 * @param blocks - Current page layers.
 * @param id - Paste destination.
 * @param inside - Whether the target accepts children.
 * @returns The requested insertion point.
 */
export function pastePlacement(blocks: Layer[], id: string, inside: boolean): Placement {
  if (inside) return { id, side: 'inside' };
  const parent = parentLayer(blocks, id);
  return { id, side: parent && panelTypes.has(parent.type) ? 'with' : 'after' };
}

/**
 * Places a new copy beside the exact source without promoting a nested block to a section.
 * A panel owns one child so both copies share a box under the original title.
 *
 * @param tree - Active page or template.
 * @param id - Source selected by the action.
 * @param copy - Independent copy with fresh layer IDs.
 * @returns The updated tree, or the original if the source has gone.
 */
export function insertLayerCopy<T extends InsertionTree>(tree: T, id: string, copy: Layer): T {
  const parent = parentLayer(tree.blocks, id);
  if (!parent && !tree.order.includes(id)) return tree;
  if (parent && panelTypes.has(parent.type)) {
    const blocks = editLayer({ sections: tree.blocks }, parent.id, panel => ({
      ...panel,
      props: { ...panel.props, labels: Array.isArray(panel.props?.labels) ? [...panel.props.labels] : [] },
      blocks: panel.blocks?.map(child => child.id === id ? { ...makeLayer('box'), blocks: [child, copy] } : child),
    })).sections;
    return { ...tree, blocks };
  }
  return insertLayers(tree, [copy], { id, side: 'after' }, !parent);
}

/**
 * Builds ordered destinations, including nested columns, without exposing removed layers.
 *
 * @param tree - Current page structure.
 * @param originals - Labels for the original visitor sections.
 * @param whole - Restrict full templates to valid section boundaries.
 * @returns Named options in reading order.
 */
export function insertionChoices(tree: InsertionTree, originals: Record<string,string>, whole: boolean, cards: Record<string,string> = {}) {
  const result: {point: Placement; text: string}[] = [{point: {id:'', side:'before'}, text:'Start of page'}];
  const placed = new Set(Object.values(tree.slots ?? {}));
  const hidden = new Set(tree.hidden);
  const roots = new Map(tree.blocks.map(block => [block.id, block]));
  const visit = (id: string, node?: Layer) => {
    if (hidden.has(id)) return;
    const original = originals[id] || (id === 'page_body' && !node ? 'Page content' : '');
    const label = tree.names?.[id] || original || (node ? layerName(node) : '');
    if (!label) return;
    const name = label.length > 64 ? label.slice(0, 61) + '…' : label;
    result.push({point:{id,side:'before'}, text:'Above ' + name});
    if (!whole) {
      if ((original && !cards['sections/' + id + '/enabled']) || node?.blocks || ['box','section','columns','grid','tabs','accordion'].includes(node?.type ?? '')) {
        result.push({point:{id,side:'inside'}, text:'Inside ' + name});
      }
      if (original) {
        for (const [path, title] of Object.entries(cards)) {
          if (!path.startsWith('sections/' + id + '/')) continue;
          result.push({point:{id:path,side:'inside'},text:(path.endsWith('/enabled') || /\/\d+$/.test(path) ? 'Inside ' : 'After ') + title});
          const wrapper = tree.blocks.find(layer => tree.rowSlots?.[layer.id] === path);
          for (const child of wrapper?.blocks ?? []) visit(child.id, child);
        }
      }
      const source = tree.slots?.[id];
      if (source) visit(source);
      const panels = node && panelTypes.has(node.type) ? Array.isArray(node.props?.labels) ? node.props.labels : [] : null;
      for (const [index, child] of (node?.blocks ?? []).entries()) {
        if (panels) result.push({point:{id:child.id,side:'with'}, text:'In ' + (String(panels[index] ?? '').trim() || layerName(child))});
        visit(child.id, child);
      }
    }
    result.push({point:{id,side:'after'}, text:'Below ' + name});
  };
  for (const id of tree.order) if (!placed.has(id)) visit(id, roots.get(id));
  result.push({point:endOfPage, text:'End of page'});
  return result;
}
