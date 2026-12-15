import { wordsOf } from '../app-pages/listOps';
import type { Layer } from './layers';

/**
 * Reconnects the two plain fields written by the old homepage Blog exporter.
 * Custom layouts, styled blocks and the stored library version stay untouched.
 *
 * @param sections - Sections from a saved template or imported file.
 * @returns A preview copy using the live article block where the old signature matches.
 */
export function recoverArticleSections(sections: Layer[]): Layer[] {
  return sections.map(section => {
    const children = section.blocks;
    if (!Array.isArray(children)) return section;
    const [heading, button] = children;
    if (section.type === 'section' && section.advanced?.label === 'Blog' && children.length === 2
      && heading?.type === 'heading' && heading.props?.level === 2 && typeof heading.props.text === 'string'
      && button?.type === 'rich_text' && typeof button.props?.html === 'string'
      && !children.some(child => child.style || child.advanced || child.blocks)
      && !/<(?:a|img|ul|ol|br|table)\b/i.test(button.props.html)) {
      const title = wordsOf(heading.props.text);
      const cta = wordsOf(button.props.html);
      if (title && cta && title.length <= 300 && cta.length <= 80) {
        return { ...section, blocks: [{
          id: heading.id, type: 'news_list', v: 1,
          props: { title, cta_label: cta, show_title: true, show_cta: true },
        }] };
      }
    }
    return { ...section, blocks: recoverArticleSections(children) };
  });
}
