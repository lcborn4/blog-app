import { Extension } from '@tiptap/core';

export type TextAlignValue = 'left' | 'center' | 'right';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textAlign: {
      setTextAlign: (align: TextAlignValue) => ReturnType;
      unsetTextAlign: () => ReturnType;
    };
  }
}

function parseAlign(element: HTMLElement): TextAlignValue | null {
  const align = element.style.textAlign;
  return align === 'center' || align === 'left' || align === 'right' ? align : null;
}

/** Paragraph and heading alignment, stored as text-align so published HTML keeps it. */
export const TextAlign = Extension.create({
  name: 'textAlign',

  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'paragraph', 'imageSide'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) => parseAlign(element),
            renderHTML: (attributes) => {
              const align = attributes['textAlign'];
              if (align !== 'center' && align !== 'left' && align !== 'right') return {};
              return { style: `text-align: ${align}` };
            }
          }
        }
      }
    ];
  },

  addCommands() {
    return {
      setTextAlign:
        (align: TextAlignValue) =>
        ({ commands }) =>
          ['paragraph', 'heading', 'imageSide']
            .map((type) => commands.updateAttributes(type, { textAlign: align }))
            .some(Boolean),
      unsetTextAlign:
        () =>
        ({ commands }) =>
          ['paragraph', 'heading', 'imageSide']
            .map((type) => commands.resetAttributes(type, 'textAlign'))
            .some(Boolean)
    };
  }
});
