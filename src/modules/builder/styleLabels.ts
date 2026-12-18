/* Plain names for the style settings and their choices. The server stores token names ("space.lg");
   an admin reads what the choice does. The sizes are the visitor app's own (sniff-react src/theme). */

const SETTINGS: Record<string, string> = {
  colour: 'Text colour', background: 'Background', text_size: 'Text size', font_style: 'Font style', text_weight: 'Text weight',
  align: 'Align', gap: 'Gap between items', spacing_top: 'Space above', spacing_bottom: 'Space below',
  spacing_left: 'Space on the left', spacing_right: 'Space on the right', radius: 'Rounded corners', shadow: 'Shadow',
  width: 'Width', height: 'Height', picture_shape: 'Picture shape', picture_fit: 'Picture fit',
};

const SPACE: Record<string, number> = { none: 0, xxs: 4, xs: 6, sm: 8, md: 10, lg: 12, xl: 14, '2xl': 16, '3xl': 18, '4xl': 20, '5xl': 24, '6xl': 28, '7xl': 32, '8xl': 40, '9xl': 48, '10xl': 64 };
const SIZE: Record<string, number> = { xs: 12, sm: 14, md: 15, base: 16, lg: 18, xl: 20, '2xl': 22, '3xl': 24, '4xl': 28, '5xl': 32, '6xl': 40, '7xl': 48 };
const RADIUS: Record<string, number> = { none: 0, xs: 4, sm: 8, md: 12, lg: 14, xl: 16, '2xl': 18, '3xl': 20, pill: 24, capsule: 48 };

const CHOICES: Record<string, string> = {
  'text.primary': 'Black', 'text.secondary': 'Dark grey', 'text.muted': 'Grey', 'text.subtle': 'Light grey', 'text.heading': 'Heading navy',
  'text.body': 'Body black', 'text.inverse': 'White', 'accent.danger': 'Red', 'accent.success': 'Green', 'accent.info': 'Blue', 'accent.warning': 'Orange',
  'surface.none': 'None (see-through)', 'surface.page': 'White', 'surface.card': 'Card white', 'surface.muted': 'Soft green-grey', 'surface.warm': 'Warm sand',
  'surface.success': 'Soft green', 'surface.info': 'Soft blue', 'surface.warning': 'Soft yellow', 'surface.danger': 'Soft red',
  'brand.strong': 'Dark brand green', 'brand.surface': 'Pale brand green',
  'weight.regular': 'Regular', 'weight.medium': 'Medium', 'weight.semi_bold': 'Semi-bold', 'weight.bold': 'Bold', 'weight.extra_bold': 'Extra bold',
  normal: 'Upright', italic: 'Italic', left: 'Left', centre: 'Centre', right: 'Right',
  'radius.full': 'Fully round', 'shadow.none': 'None', 'shadow.card': 'Soft (card)', 'shadow.pill': 'Light (button)', 'shadow.dropdown': 'Strong (menu)',
  'width.auto': 'As wide as its content', 'width.full': 'Full width', 'width.wide': 'Wide (up to 1366 px)', 'width.content': 'Content (up to 960 px)',
  'width.narrow': 'Narrow (up to 720 px)', 'width.form': 'Form (up to 520 px)',
  'height.auto': 'As tall as its content', 'height.xs': '80 px', 'height.sm': '160 px', 'height.md': '240 px', 'height.lg': '360 px', 'height.xl': '480 px',
  'shape.natural': 'As uploaded', 'shape.square': 'Square', 'shape.landscape': 'Landscape (4:3)', 'shape.wide': 'Wide (16:9)', 'shape.portrait': 'Portrait (3:4)',
  'shape.circle': 'Circle', 'fit.cover': 'Fill the shape (may crop)', 'fit.contain': 'Show the whole picture',
};

/** Words for a name this admin has no label for yet: "space.new_one" reads "Space new one". */
const plain = (text: string) => text.replace(/[._]/g, ' ').replace(/^./, letter => letter.toUpperCase());

/**
 * Names a style setting the way an admin would say it.
 *
 * @param key - The setting, as the server names it.
 * @returns Its label.
 */
export function settingLabel(key: string): string {
  return SETTINGS[key] ?? plain(key);
}

/**
 * Names one choice of a style setting by what it does.
 *
 * @param setting - The setting the choice belongs to (brand green differs between words and backgrounds).
 * @param token - The stored token name.
 * @returns A size in pixels, a colour's name, or the token in plain words when it is new to this admin.
 */
export function choiceLabel(setting: string, token: string): string {
  if (token === 'brand.primary') return setting === 'background' ? 'Brand green' : 'Brand green (readable)';
  const [scale, step = ''] = token.split('.');
  const size = scale === 'space' ? SPACE[step] : scale === 'size' ? SIZE[step] : scale === 'radius' ? RADIUS[step] : undefined;
  if (size !== undefined) return size === 0 ? 'None' : size + ' px';
  return CHOICES[token] ?? plain(token);
}

const WORDS = ['colour', 'text_size', 'font_style', 'text_weight'];
const BOX = ['background', 'spacing_left', 'spacing_right', 'gap', 'radius', 'shadow', 'width'];
/* Settings that change nothing on the visitor page for a block (measured on the visitor app, 16 Dec 2026):
   a container has no words of its own, a spacer is only its height, a line is only its colour and room. */
const NO_EFFECT: Record<string, readonly string[]> = {
  box: WORDS, columns: WORDS, grid: WORDS, picture: WORDS,
  gallery: [...WORDS, 'align'], tabs: [...WORDS, 'align'], carousel: [...WORDS, 'align'],
  icon: ['font_style', 'text_weight'],
  spacer: [...WORDS, ...BOX, 'align', 'spacing_top', 'spacing_bottom'],
  divider: [...WORDS.slice(1), ...BOX, 'align', 'height'],
};

/**
 * Says whether a style setting does anything for a kind of block, so the panel offers only what works.
 *
 * @param type - The block's type.
 * @param key - The style setting.
 * @returns False only where the setting is known to change nothing.
 */
export function settingApplies(type: string, key: string): boolean {
  if (key.startsWith('picture_')) return type === 'picture';
  return !NO_EFFECT[type]?.includes(key);
}
