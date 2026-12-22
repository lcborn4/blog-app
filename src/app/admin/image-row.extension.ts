import { Node, mergeAttributes } from '@tiptap/core';

/** Text that sits beside a photo. `before` is shown on the left. */
export const ImageSide = Node.create({
  name: 'imageSide',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      side: { default: 'after' }
    };
  },

  parseHTML() {
    return [
      {
        tag: 'p.blog-image-side',
        getAttrs: (element) => ({
          side: element instanceof HTMLElement && element.dataset['side'] === 'before' ? 'before' : 'after'
        })
      }
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const side = HTMLAttributes['side'] === 'before' ? 'before' : 'after';
    return ['p', mergeAttributes(HTMLAttributes, { class: 'blog-image-side', 'data-side': side }), 0];
  }
});

/** A row of images that sit beside each other. */
export const ImageRow = Node.create({
  name: 'imageRow',
  group: 'block',
  content: '(image | paragraph | imageSide)+',
  defining: true,

  parseHTML() {
    return [{ tag: 'div.blog-image-row' }];
  },

  renderHTML() {
    return ['div', { class: 'blog-image-row' }, 0];
  },

  addNodeView() {
    return () => {
      const dom = document.createElement('div');
      dom.className = 'blog-image-row';
      return { dom, contentDOM: dom };
    };
  }
});
