import Image from '@tiptap/extension-image';
import { mergeAttributes } from '@tiptap/core';
import type { Editor, NodeViewRendererProps } from '@tiptap/core';
import type { Node as ProseMirrorNode, Slice } from '@tiptap/pm/model';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ImageLayout } from '../blog/blog-config';

declare module '@tiptap/extension-image' {
  interface ImageOptions {
    layout: ImageLayout;
  }
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    resizableImage: {
      setImageWidth: (width: string | null) => ReturnType;
      setImageAlign: (align: ImageAlign) => ReturnType;
      insertParagraphAfterImage: (pos: number) => ReturnType;
    };
  }
}

type ImageAlign = 'left' | 'center' | 'right';

function defaultAlign(layout: ImageLayout): ImageAlign {
  return layout === 'column' ? 'center' : 'left';
}

function normalizeAlign(value: unknown, layout: ImageLayout): ImageAlign {
  return value === 'left' || value === 'center' || value === 'right' ? value : defaultAlign(layout);
}

function normalizeWidth(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return `${trimmed}px`;
  return trimmed;
}

function readExplicitWidth(element: HTMLElement | null | undefined): string | null {
  if (!element) return null;
  return (
    normalizeWidth(element.getAttribute('data-width')) ||
    normalizeWidth(element.style?.width) ||
    normalizeWidth(element.getAttribute('width'))
  );
}

/**
 * Saved markup puts the chosen size on the figure. The img is always
 * `width: 100%` so it fills that figure. TipTap runs attribute parseHTML
 * after the figure rule and would otherwise copy the img's 100%.
 */
function widthFromParsedElement(element: HTMLElement): string {
  if (element.tagName === 'FIGURE') {
    const figureWidth = readExplicitWidth(element);
    if (figureWidth) return figureWidth;
    const imgWidth = readExplicitWidth(element.querySelector('img'));
    if (imgWidth && imgWidth !== '100%') return imgWidth;
    return '100%';
  }
  const img = element.tagName === 'IMG' ? element : element.querySelector('img');
  return readExplicitWidth(img) || '100%';
}

function applyWidth(
  dom: HTMLElement,
  img: HTMLImageElement,
  width: string | null | undefined,
  layout: ImageLayout,
  align?: unknown
): void {
  const next = normalizeWidth(width) || '100%';
  const nextAlign = normalizeAlign(align, layout);
  dom.style.width = next;
  dom.style.maxWidth = '100%';
  dom.dataset['align'] = nextAlign;
  if (nextAlign === 'center') {
    dom.style.display = 'block';
    dom.style.marginLeft = 'auto';
    dom.style.marginRight = 'auto';
    dom.style.marginTop = layout === 'column' ? '0.25rem' : '0.5rem';
    dom.style.marginBottom = layout === 'column' ? '0.25rem' : '0.5rem';
    dom.style.textAlign = 'center';
    dom.style.verticalAlign = '';
  } else if (nextAlign === 'right') {
    dom.style.display = 'block';
    dom.style.marginLeft = 'auto';
    dom.style.marginRight = '0';
    dom.style.marginTop = layout === 'column' ? '0.25rem' : '0.5rem';
    dom.style.marginBottom = layout === 'column' ? '0.25rem' : '0.5rem';
    dom.style.textAlign = 'center';
    dom.style.verticalAlign = '';
  } else if (layout === 'column') {
    dom.style.display = 'block';
    dom.style.marginLeft = '0';
    dom.style.marginRight = 'auto';
    dom.style.marginTop = '0.25rem';
    dom.style.marginBottom = '0.25rem';
    dom.style.textAlign = 'center';
    dom.style.verticalAlign = '';
  } else {
    dom.style.display = 'inline-block';
    dom.style.marginLeft = '0';
    dom.style.marginRight = '1rem';
    dom.style.marginTop = '0.5rem';
    dom.style.marginBottom = '0.5rem';
    dom.style.textAlign = '';
    dom.style.verticalAlign = 'top';
  }
  img.style.width = '100%';
  img.style.height = 'auto';
  img.style.maxWidth = '100%';
  img.style.display = 'block';
}

function currentPos(getPos: NodeViewRendererProps['getPos']): number | null {
  if (typeof getPos !== 'function') return null;
  const pos = getPos();
  return typeof pos === 'number' ? pos : null;
}

function syncWidthButtons(toolbar: HTMLElement, width: string | null | undefined): void {
  const normalized = normalizeWidth(width) || '100%';
  toolbar.querySelectorAll<HTMLButtonElement>('[data-width]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset['width'] === normalized);
  });
}

function syncAlignButtons(toolbar: HTMLElement, align: unknown, layout: ImageLayout): void {
  const normalized = normalizeAlign(align, layout);
  toolbar.querySelectorAll<HTMLButtonElement>('[data-align]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset['align'] === normalized);
  });
}

function widthPercent(node: ProseMirrorNode): number {
  const match = /^(\d+(?:\.\d+)?)%$/.exec(String(node.attrs['width'] || '100%').trim());
  return match ? Number(match[1]) : 100;
}

function withWidth(node: ProseMirrorNode, width: string): ProseMirrorNode {
  return node.type.create({ ...node.attrs, width }, null, node.marks);
}

function fitRow(nodes: ProseMirrorNode[]): ProseMirrorNode[] {
  const sum = nodes.reduce((total, node) => total + (node.type.name === 'image' ? widthPercent(node) : 0), 0);
  const scale = sum > 100 ? 100 / sum : 1;
  return nodes.map((node) => {
    if (node.type.name !== 'image') return node;
    const width = scale === 1 ? Math.round(widthPercent(node)) : Math.max(10, Math.round(widthPercent(node) * scale));
    return withWidth(node, `${width}%`);
  });
}

function imageCount(node: ProseMirrorNode): number {
  let count = 0;
  node.forEach((child) => {
    if (child.type.name === 'image') count += 1;
  });
  return count;
}

function tidyImageRows(tr: Transaction): void {
  let found = true;
  while (found) {
    found = false;
    tr.doc.descendants((node, pos) => {
      if (found) return false;
      if (node.type.name !== 'imageRow') return true;
      const selection = tr.selection;
      node.forEach((child, offset) => {
        const isText = child.type.name === 'paragraph' || child.type.name === 'imageSide';
        if (found || !isText || child.textContent.trim()) return;
        const childPos = pos + 1 + offset;
        const inside = selection.from > childPos && selection.from < childPos + child.nodeSize;
        if (inside) return;
        tr.delete(childPos, childPos + child.nodeSize);
        found = true;
      });
      if (found) return false;
      const images = imageCount(node);
      if (images === 0 || node.childCount <= 1) {
        if (node.childCount === 1) tr.replaceWith(pos, pos + node.nodeSize, node.child(0));
        else if (node.childCount > 1) tr.replaceWith(pos, pos + node.nodeSize, node.content);
        else tr.delete(pos, pos + node.nodeSize);
        found = true;
      }
      return false;
    });
  }
}

let draggedFrom: number | null = null;
let imageDragPreview: HTMLElement | null = null;
let imageDragOffset = { x: 0, y: 0 };
let emptyDragImage: HTMLCanvasElement | null = null;

function clearImageDragPreview(): void {
  imageDragPreview?.remove();
  imageDragPreview = null;
}

function hideNativeDragImage(event: DragEvent): void {
  if (!event.dataTransfer) return;
  if (!emptyDragImage) {
    emptyDragImage = document.createElement('canvas');
    emptyDragImage.width = 1;
    emptyDragImage.height = 1;
  }
  event.dataTransfer.setDragImage(emptyDragImage, 0, 0);
}

function moveImageDragPreview(event: DragEvent): void {
  if (!imageDragPreview) return;
  imageDragPreview.style.left = `${event.clientX - imageDragOffset.x}px`;
  imageDragPreview.style.top = `${event.clientY - imageDragOffset.y}px`;
}

function setImageDragPreview(event: DragEvent, figure: HTMLElement): void {
  clearImageDragPreview();

  const rect = figure.getBoundingClientRect();
  const preview = figure.cloneNode(true) as HTMLElement;
  preview.classList.add('rte-image-drag-preview');
  preview.classList.remove(
    'rte-image-node',
    'is-selected',
    'is-hovered',
    'is-drop-before',
    'is-drop-after',
    'is-drop-above',
    'is-drop-below'
  );
  preview.querySelectorAll('.rte-image-toolbar, .rte-image-handle').forEach((element) => element.remove());
  preview.style.position = 'fixed';
  preview.style.width = `${Math.max(rect.width, 1)}px`;
  preview.style.margin = '0';
  preview.style.pointerEvents = 'none';
  preview.style.opacity = '1';
  preview.style.zIndex = '10000';
  document.body.appendChild(preview);
  imageDragPreview = preview;

  imageDragOffset = {
    x: Math.min(Math.max(event.clientX - rect.left, 0), rect.width),
    y: Math.min(Math.max(event.clientY - rect.top, 0), rect.height)
  };
  moveImageDragPreview(event);
  hideNativeDragImage(event);
}

function imagePosFromDOM(view: EditorView, dom: Node): number | null {
  try {
    const pos = view.posAtDOM(dom, 0);
    if (view.state.doc.nodeAt(pos)?.type.name === 'image') return pos;
    const $pos = view.state.doc.resolve(pos);
    if ($pos.nodeAfter?.type.name === 'image') return $pos.pos;
    if ($pos.nodeBefore?.type.name === 'image') return $pos.pos - $pos.nodeBefore.nodeSize;
  } catch {
    return null;
  }
  return null;
}

function draggedImage(view: EditorView): { from: number; node: ProseMirrorNode } | null {
  const dragging = (view as EditorView & { dragging?: { node?: NodeSelection } | null }).dragging;
  const selection = dragging?.node;
  const from =
    selection?.node?.type.name === 'image'
      ? selection.from
      : view.state.selection instanceof NodeSelection && view.state.selection.node.type.name === 'image'
        ? view.state.selection.from
        : draggedFrom;
  if (from == null) return null;
  const node = view.state.doc.nodeAt(from);
  if (!node || node.type.name !== 'image') return null;
  return { from, node };
}

type DropPlace = 'before' | 'after' | 'above' | 'below';

function imageRects(view: EditorView): Array<{ pos: number; rect: DOMRect }> {
  const found: Array<{ pos: number; rect: DOMRect }> = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'image') return true;
    const dom = view.nodeDOM(pos);
    const frame = dom instanceof HTMLElement ? dom.querySelector('.rte-image-frame') ?? dom : null;
    if (frame instanceof HTMLElement) found.push({ pos, rect: frame.getBoundingClientRect() });
    return false;
  });
  return found;
}

/** The strip where two photos face each other. Dropping there lands in the middle. */
function betweenImages(
  images: Array<{ pos: number; rect: DOMRect }>,
  x: number,
  y: number
): { pos: number; place: DropPlace } | null {
  let best: { pos: number; place: DropPlace; score: number } | null = null;

  const horizontal = [...images].sort((a, b) => a.rect.left - b.rect.left || a.rect.top - b.rect.top);
  for (let index = 0; index < horizontal.length - 1; index += 1) {
    const left = horizontal[index];
    const right = horizontal[index + 1];
    const overlapY = Math.min(left.rect.bottom, right.rect.bottom) - Math.max(left.rect.top, right.rect.top);
    const minH = Math.min(left.rect.height, right.rect.height);
    if (overlapY <= minH * 0.45) continue;
    const pad = Math.min(72, left.rect.width * 0.45, right.rect.width * 0.45);
    const x0 = left.rect.right - pad;
    const x1 = right.rect.left + pad;
    const y0 = Math.max(left.rect.top, right.rect.top);
    const y1 = Math.min(left.rect.bottom, right.rect.bottom);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const score = Math.abs(right.rect.left - left.rect.right);
    if (!best || score < best.score) best = { pos: left.pos, place: 'after', score };
  }

  const vertical = [...images].sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  for (let index = 0; index < vertical.length - 1; index += 1) {
    const upper = vertical[index];
    const lower = vertical[index + 1];
    const overlapX = Math.min(upper.rect.right, lower.rect.right) - Math.max(upper.rect.left, lower.rect.left);
    const minW = Math.min(upper.rect.width, lower.rect.width);
    if (overlapX <= minW * 0.45) continue;
    const pad = Math.min(24, upper.rect.height * 0.18, lower.rect.height * 0.18);
    const y0 = upper.rect.bottom - pad;
    const y1 = lower.rect.top + pad;
    const overlapLeft = Math.max(upper.rect.left, lower.rect.left);
    const overlapRight = Math.min(upper.rect.right, lower.rect.right);
    const overlapWidth = Math.max(overlapRight - overlapLeft, 1);
    const x0 = overlapLeft + overlapWidth * 0.3;
    const x1 = overlapRight - overlapWidth * 0.3;
    if (y < y0 || y > y1 || x < x0 || x > x1) continue;
    const score = Math.abs(lower.rect.top - upper.rect.bottom);
    if (!best || score < best.score) best = { pos: upper.pos, place: 'below', score };
  }

  return best ? { pos: best.pos, place: best.place } : null;
}

function placeOnImage(x: number, y: number, rect: DOMRect): DropPlace {
  const relX = (x - rect.left) / Math.max(rect.width, 1);
  const relY = (y - rect.top) / Math.max(rect.height, 1);
  if (relX < 0.3) return 'before';
  if (relX > 0.7) return 'after';
  return relY < 0.5 ? 'above' : 'below';
}

function imageTarget(
  view: EditorView,
  event: DragEvent
): { pos: number; place: DropPlace } | null {
  const source = draggedImage(view);
  const images = imageRects(view).filter((image) => image.pos !== source?.from);
  if (!images.length) return null;

  let best: { pos: number; rect: DOMRect; dist: number } | null = null;
  for (const image of images) {
    const dx = Math.max(image.rect.left - event.clientX, 0, event.clientX - image.rect.right);
    const dy = Math.max(image.rect.top - event.clientY, 0, event.clientY - image.rect.bottom);
    const dist = Math.hypot(dx, dy);
    if (dist > 28) continue;
    if (!best || dist < best.dist) best = { ...image, dist };
  }

  // The left and right of a photo always sit beside it, including when the
  // photos are stacked. That is how a column becomes a row again.
  if (best && best.dist === 0) {
    const relX = (event.clientX - best.rect.left) / Math.max(best.rect.width, 1);
    if (relX < 0.3) return { pos: best.pos, place: 'before' };
    if (relX > 0.7) return { pos: best.pos, place: 'after' };
  }

  const between = betweenImages(images, event.clientX, event.clientY);
  if (between) return between;
  if (!best) return null;
  return { pos: best.pos, place: placeOnImage(event.clientX, event.clientY, best.rect) };
}

function clearImageDropHint(): void {
  document
    .querySelectorAll(
      '.rte-image-node.is-drop-before, .rte-image-node.is-drop-after, .rte-image-node.is-drop-above, .rte-image-node.is-drop-below'
    )
    .forEach((element) => {
      element.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-above', 'is-drop-below');
    });
}

function showImageDropHint(view: EditorView, event: DragEvent): void {
  clearImageDropHint();
  const source = draggedImage(view);
  const target = imageTarget(view, event);
  if (!source || !target || target.pos === source.from) return;
  const dom = view.nodeDOM(target.pos);
  if (!(dom instanceof HTMLElement)) return;
  dom.classList.add(`is-drop-${target.place}`);
}

function imageNear(doc: ProseMirrorNode, pos: number): { pos: number; node: ProseMirrorNode } | null {
  const direct = doc.nodeAt(pos);
  if (direct?.type.name === 'image') return { pos, node: direct };
  const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  if ($pos.nodeBefore?.type.name === 'image') {
    return { pos: $pos.pos - $pos.nodeBefore.nodeSize, node: $pos.nodeBefore };
  }
  if ($pos.nodeAfter?.type.name === 'image') return { pos: $pos.pos, node: $pos.nodeAfter };
  return null;
}

function placeImageBeside(view: EditorView, event: DragEvent, _slice: Slice, moved: boolean): boolean {
  if (!moved) return false;
  const source = draggedImage(view);
  const target = imageTarget(view, event);
  if (!source || !target) return false;
  if (target.pos === source.from) return true;

  let tr = view.state.tr;
  const $from = tr.doc.resolve(source.from);
  if ($from.parent.type.name === 'imageRow' && $from.parent.childCount === 1) {
    const rowPos = $from.before($from.depth);
    tr = tr.delete(rowPos, rowPos + $from.parent.nodeSize);
  } else {
    tr = tr.delete(source.from, source.from + source.node.nodeSize);
  }
  tidyImageRows(tr);

  const found = imageNear(tr.doc, tr.mapping.map(target.pos));
  if (!found) return false;
  const mappedTarget = found.pos;
  const targetNode = found.node;
  const rowType = view.state.schema.nodes['imageRow'];
  if (!rowType) return false;
  const copy = source.node.type.create({ ...source.node.attrs }, null, source.node.marks);
  const $target = tr.doc.resolve(mappedTarget);

  let selected = mappedTarget;
  if ($target.parent.type.name === 'imageRow') {
    const rowPos = $target.before($target.depth);
    const row = $target.parent;
    const kids: ProseMirrorNode[] = [];
    let targetIndex = 0;
    let offset = 0;
    row.forEach((child) => {
      if (rowPos + 1 + offset === mappedTarget) targetIndex = kids.length;
      kids.push(child);
      offset += child.nodeSize;
    });
    const beside = target.place === 'before' || target.place === 'after';
    if (!beside) {
      const rowPos = $target.parent.type.name === 'imageRow' ? $target.before($target.depth) : mappedTarget;
      const afterContainer =
        $target.parent.type.name === 'imageRow' ? rowPos + $target.parent.nodeSize : mappedTarget + targetNode.nodeSize;
      const insertAt = target.place === 'above' ? rowPos : afterContainer;
      tr.insert(insertAt, copy);
      const selection = NodeSelection.create(tr.doc, insertAt);
      view.dispatch(tr.setSelection(selection).scrollIntoView());
      return true;
    }

    kids.splice(target.place === 'before' ? targetIndex : targetIndex + 1, 0, copy);
    const fitted = fitRow(kids);
    const insertAt = target.place === 'before' ? targetIndex : targetIndex + 1;
    tr.replaceWith(rowPos, rowPos + row.nodeSize, rowType.create(null, fitted));
    selected = rowPos + 1;
    for (let index = 0; index < insertAt; index += 1) selected += fitted[index].nodeSize;
  } else {
    if (target.place === 'above' || target.place === 'below') {
      const insertAt = target.place === 'above' ? mappedTarget : mappedTarget + targetNode.nodeSize;
      tr.insert(insertAt, copy);
      const selection = NodeSelection.create(tr.doc, insertAt);
      view.dispatch(tr.setSelection(selection).scrollIntoView());
      return true;
    }

    const kids = target.place === 'before' ? [copy, targetNode] : [targetNode, copy];
    const fitted = fitRow(kids);
    tr.replaceWith(mappedTarget, mappedTarget + targetNode.nodeSize, rowType.create(null, fitted));
    selected = target.place === 'before' ? mappedTarget + 1 : mappedTarget + 1 + fitted[0].nodeSize;
  }

  const selection = NodeSelection.create(tr.doc, selected);
  view.dispatch(tr.setSelection(selection).scrollIntoView());
  return true;
}

function packImages(rowType: ProseMirrorNode['type'], kids: ProseMirrorNode[]): ProseMirrorNode | null {
  if (!kids.length) return null;
  if (kids.length === 1) return kids[0];
  return rowType.create(null, kids);
}

/** Open a paragraph after this image. Later photos in the same row move below that text. */
function insertParagraphAfterImage(pos: number) {
  return ({ state, dispatch }: { state: EditorView['state']; dispatch?: (tr: Transaction) => void }) => {
    const image = state.doc.nodeAt(pos);
    const rowType = state.schema.nodes['imageRow'];
    const paragraphType = state.schema.nodes['paragraph'];
    if (!image || image.type.name !== 'image' || !paragraphType) return false;
    const paragraph = paragraphType.createAndFill();
    if (!paragraph) return false;
    const $pos = state.doc.resolve(pos);
    const tr = state.tr;
    let cursorAt = pos + image.nodeSize + 1;

    if (rowType && $pos.parent.type === rowType) {
      const rowPos = $pos.before($pos.depth);
      const kids: ProseMirrorNode[] = [];
      $pos.parent.forEach((child) => kids.push(child));
      const index = $pos.index($pos.depth);
      const parts = [
        packImages(rowType, kids.slice(0, index + 1)),
        paragraph,
        packImages(rowType, kids.slice(index + 1))
      ].filter((part): part is ProseMirrorNode => !!part);
      tr.replaceWith(rowPos, rowPos + $pos.parent.nodeSize, parts);
      cursorAt = rowPos + parts[0].nodeSize + 1;
    } else {
      const insertAt = pos + image.nodeSize;
      tr.insert(insertAt, paragraph);
      cursorAt = insertAt + 1;
    }

    tr.setSelection(TextSelection.create(tr.doc, cursorAt));
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
  };
}

function reselect(editor: Editor, getPos: NodeViewRendererProps['getPos']): void {
  const pos = currentPos(getPos);
  if (pos === null) return;
  // Keep node selected after toolbar actions so the floating menu stays open.
  requestAnimationFrame(() => {
    editor.commands.setNodeSelection(pos);
  });
}

function createImageToolbar(
  editor: Editor,
  getPos: NodeViewRendererProps['getPos'],
  onCaption: () => void,
  onInteract: (active: boolean) => void
): HTMLElement {
  const toolbar = document.createElement('div');
  toolbar.className = 'rte-image-toolbar';
  toolbar.setAttribute('contenteditable', 'false');

  const sizeLabel = document.createElement('span');
  sizeLabel.className = 'rte-image-toolbar-label';
  sizeLabel.textContent = 'Size';
  toolbar.appendChild(sizeLabel);

  const sizes: Array<{ label: string; width: string; title: string }> = [
    { label: 'S', width: '33%', title: 'Small (33%)' },
    { label: 'M', width: '66%', title: 'Medium (66%)' },
    { label: 'Full', width: '100%', title: 'Full width' }
  ];

  for (const size of sizes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rte-image-toolbar-btn';
    btn.textContent = size.label;
    btn.title = size.title;
    btn.dataset['tooltip'] = size.title;
    btn.dataset['width'] = size.width;
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onInteract(true);
      const pos = currentPos(getPos);
      if (pos === null) return;
      editor
        .chain()
        .setNodeSelection(pos)
        .updateAttributes('image', { width: size.width })
        .setNodeSelection(pos)
        .run();
      reselect(editor, getPos);
      window.setTimeout(() => onInteract(false), 50);
    });
    toolbar.appendChild(btn);
  }

  const alignDivider = document.createElement('span');
  alignDivider.className = 'rte-image-toolbar-divider';
  toolbar.appendChild(alignDivider);

  const aligns: Array<{ label: string; align: ImageAlign; title: string }> = [
    { label: 'Left', align: 'left', title: 'Align left' },
    { label: 'Center', align: 'center', title: 'Center image' },
    { label: 'Right', align: 'right', title: 'Align right' }
  ];

  for (const item of aligns) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rte-image-toolbar-btn';
    btn.textContent = item.label;
    btn.title = item.title;
    btn.dataset['tooltip'] = item.title;
    btn.dataset['align'] = item.align;
    btn.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onInteract(true);
      const pos = currentPos(getPos);
      if (pos === null) return;
      editor
        .chain()
        .setNodeSelection(pos)
        .updateAttributes('image', { align: item.align })
        .setNodeSelection(pos)
        .run();
      reselect(editor, getPos);
      window.setTimeout(() => onInteract(false), 50);
    });
    toolbar.appendChild(btn);
  }

  const divider = document.createElement('span');
  divider.className = 'rte-image-toolbar-divider';
  toolbar.appendChild(divider);

  const captionBtn = document.createElement('button');
  captionBtn.type = 'button';
  captionBtn.className = 'rte-image-toolbar-btn';
  captionBtn.textContent = 'Caption';
  captionBtn.title = 'Add a caption under this photo';
  captionBtn.dataset['tooltip'] = 'Add a caption under this photo';
  captionBtn.addEventListener('mousedown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    onInteract(true);
    onCaption();
  });
  toolbar.appendChild(captionBtn);

  toolbar.addEventListener(
    'pointerdown',
    (event) => {
      event.stopPropagation();
      onInteract(true);
    },
    true
  );

  return toolbar;
}

type TextSpot =
  | { kind: 'beside'; pos: number; side: 'before' | 'after' }
  | { kind: 'under'; pos: number };

function textSpot(view: EditorView, event: MouseEvent): TextSpot | null {
  const target = event.target;
  if (!(target instanceof Element)) return null;
  if (target.closest('.rte-image-toolbar, .rte-image-caption-input, .rte-image-handle')) return null;
  const block = target.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote');
  if (block instanceof HTMLElement) {
    const blockRect = block.getBoundingClientRect();
    if (
      event.clientY >= blockRect.top &&
      event.clientY <= blockRect.bottom &&
      event.clientX >= blockRect.left &&
      event.clientX <= blockRect.right
    ) {
      return null;
    }
  }

  const editor = view.dom.getBoundingClientRect();
  const x = event.clientX;
  const y = event.clientY;
  if (x < editor.left - 4 || x > editor.right + 4 || y < editor.top || y > editor.bottom) return null;

  const images = imageRects(view);
  const band = images.filter((image) => y >= image.rect.top - 6 && y <= image.rect.bottom + 6);
  const sortedBand = [...band].sort((a, b) => a.rect.left - b.rect.left);
  for (let index = 0; index < sortedBand.length - 1; index += 1) {
    const gap = (sortedBand[index].rect.right + sortedBand[index + 1].rect.left) / 2;
    if (Math.abs(x - gap) <= 18) return { kind: 'beside', pos: sortedBand[index].pos, side: 'after' };
  }
  const onPhoto = band.some((image) => x >= image.rect.left && x <= image.rect.right);
  if (onPhoto) return null;

  if (band.length) {
    const sorted = [...band].sort((a, b) => a.rect.left - b.rect.left);
    if (x < sorted[0].rect.left) return { kind: 'beside', pos: sorted[0].pos, side: 'before' };
    const last = sorted[sorted.length - 1];
    if (x > last.rect.right) return { kind: 'beside', pos: last.pos, side: 'after' };
    for (let index = 0; index < sorted.length - 1; index += 1) {
      if (x > sorted[index].rect.right && x < sorted[index + 1].rect.left) {
        return { kind: 'beside', pos: sorted[index].pos, side: 'after' };
      }
    }
  }

  const above = images
    .filter((image) => y >= image.rect.bottom - 2 && y - image.rect.bottom <= 48)
    .sort((a, b) => b.rect.bottom - a.rect.bottom)[0];
  if (!above) return null;
  return { kind: 'under', pos: above.pos };
}

function focusCaret(view: EditorView, pos: number): void {
  const $pos = view.state.doc.resolve(Math.max(1, Math.min(pos, view.state.doc.content.size)));
  const selection = TextSelection.near($pos);
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
  view.focus();
}

function placeTextCaret(view: EditorView, spot: TextSpot): void {
  const paragraphType = view.state.schema.nodes['paragraph'];
  const rowType = view.state.schema.nodes['imageRow'];
  if (!paragraphType) return;
  const paragraph = paragraphType.createAndFill();
  if (!paragraph) return;
  const imagePos = spot.pos;
  const image = view.state.doc.nodeAt(imagePos);
  if (!image || image.type.name !== 'image') return;
  const $image = view.state.doc.resolve(imagePos);

  if (spot.kind === 'under') {
    let blockPos = imagePos;
    let blockSize = image.nodeSize;
    if ($image.parent.type.name === 'imageRow') {
      blockPos = $image.before($image.depth);
      blockSize = $image.parent.nodeSize;
    }
    const after = blockPos + blockSize;
    const next = view.state.doc.nodeAt(after);
    if (next?.type.name === 'paragraph') {
      focusCaret(view, after + 1);
      return;
    }
    const tr = view.state.tr.insert(after, paragraph);
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
    view.focus();
    return;
  }

  if ($image.parent.type.name === 'imageRow') {
    const existing = textBeside(view.state.doc, imagePos, spot.side);
    if (existing != null) {
      focusCaret(view, existing + 1);
      return;
    }
    const text = sideText(view, spot.side) ?? paragraph;
    let insertAt = imagePos + image.nodeSize;
    const next = view.state.doc.nodeAt(insertAt);
    if (spot.side === 'after' && next?.type.name === 'imageSide' && next.attrs['side'] === 'before') {
      insertAt += next.nodeSize;
    }
    const tr = view.state.tr.insert(insertAt, text);
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, insertAt + 1)).scrollIntoView());
    view.focus();
    return;
  }

  if (!rowType) return;
  const text = sideText(view, spot.side) ?? paragraph;
  const row = rowType.create(null, [image, text]);
  const tr = view.state.tr.replaceWith(imagePos, imagePos + image.nodeSize, row);
  const cursor = imagePos + image.nodeSize + 2;
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, cursor)).scrollIntoView());
  view.focus();
}

function sideText(view: EditorView, side: 'before' | 'after'): ProseMirrorNode | null {
  const type = view.state.schema.nodes['imageSide'];
  if (!type || side === 'after') return view.state.schema.nodes['paragraph']?.createAndFill() ?? null;
  return type.createAndFill({ side: 'before' });
}

/** Text sitting on this photo's left or right, not text elsewhere in the row. */
function textBeside(doc: ProseMirrorNode, imagePos: number, side: 'before' | 'after'): number | null {
  const image = doc.nodeAt(imagePos);
  if (!image || image.type.name !== 'image') return null;
  const at = imagePos + image.nodeSize;
  const next = doc.nodeAt(at);
  if (side === 'before') {
    if (next?.type.name === 'imageSide' && next.attrs['side'] === 'before') return at;
    return null;
  }
  let afterPos = at;
  if (next?.type.name === 'imageSide' && next.attrs['side'] === 'before') afterPos += next.nodeSize;
  const after = doc.nodeAt(afterPos);
  if (after?.type.name === 'paragraph') return afterPos;
  if (after?.type.name === 'imageSide' && after.attrs['side'] === 'after') return afterPos;
  return null;
}

function markTextGap(view: EditorView, event: MouseEvent): void {
  if (view.dom.classList.contains('is-image-dragging')) {
    view.dom.classList.remove('is-text-gap');
    return;
  }
  const spot = textSpot(view, event);
  view.dom.classList.toggle('is-text-gap', spot?.kind === 'beside');
}

let openedText = false;

function openTextAtClick(view: EditorView, event: MouseEvent): boolean {
  const spot = textSpot(view, event);
  if (!spot) return false;
  event.preventDefault();
  placeTextCaret(view, spot);
  return true;
}

export const ResizableImage = Image.extend({
  name: 'image',

  addOptions() {
    return {
      ...this.parent!(),
      /** Set from environment.imageLayout at editor bootstrap. */
      layout: 'column' as ImageLayout
    };
  },

  inline() {
    return this.options.layout === 'inline';
  },

  group() {
    return this.options.layout === 'inline' ? 'inline' : 'block';
  },

  draggable: true,
  atom: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: '100%',
        parseHTML: (element: HTMLElement) => widthFromParsedElement(element),
        renderHTML: () => ({})
      },
      caption: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          if (element.tagName === 'FIGURE') {
            return element.querySelector('figcaption')?.textContent?.trim() || null;
          }
          return (
            element.getAttribute('data-caption') ||
            element.getAttribute('title') ||
            null
          );
        },
        renderHTML: () => ({})
      },
      align: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const figure = element.tagName === 'FIGURE' ? element : element.closest?.('figure');
          const value = figure?.getAttribute('data-align') || element.getAttribute('data-align');
          return value === 'left' || value === 'center' || value === 'right' ? value : null;
        },
        renderHTML: () => ({})
      },
      title: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const img =
            element.tagName === 'IMG'
              ? element
              : element.querySelector?.('img') || element;
          return (img as HTMLElement).getAttribute?.('title');
        },
        renderHTML: (attributes: { title?: string | null; caption?: string | null; alt?: string | null }) => {
          const title = attributes.title || attributes.caption || attributes.alt;
          return title ? { title } : {};
        }
      }
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure.blog-figure',
        getAttrs: (node) => {
          const element = node as HTMLElement;
          const img = element.querySelector('img');
          if (!img) return false;
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt'),
            title: img.getAttribute('title'),
            width: widthFromParsedElement(element),
            caption: element.querySelector('figcaption')?.textContent?.trim() || null,
            align: element.getAttribute('data-align')
          };
        }
      },
      {
        tag: 'img[src]'
      }
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const layout = (this.options.layout as ImageLayout) || 'column';
    const width = normalizeWidth(node.attrs['width']) || '100%';
    const align = normalizeAlign(node.attrs['align'], layout);
    const caption =
      typeof node.attrs['caption'] === 'string' ? node.attrs['caption'].trim() : '';
    const alt = (HTMLAttributes['alt'] as string | undefined) || caption || null;
    const title =
      (HTMLAttributes['title'] as string | undefined) || caption || alt || null;

    const imgAttrs = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
      class: 'blog-image',
      style: 'width: 100%; height: auto; max-width: 100%;',
      ...(alt ? { alt } : {}),
      ...(title ? { title } : {})
    });
    delete imgAttrs['caption'];
    delete imgAttrs['data-caption'];
    delete imgAttrs['width'];

    const figureAttrs = {
      class: 'blog-figure',
      'data-width': width,
      'data-align': align,
      style:
        align === 'center'
          ? `width: ${width}; max-width: 100%; display: block; margin-left: auto; margin-right: auto;`
          : align === 'right'
            ? `width: ${width}; max-width: 100%; display: block; margin-left: auto; margin-right: 0;`
            : layout === 'column'
              ? `width: ${width}; max-width: 100%; display: block; margin-left: 0; margin-right: auto;`
              : `width: ${width}; max-width: 100%; display: inline-block; vertical-align: top; margin: 0.5rem 1rem 0.5rem 0;`
    };

    if (caption) {
      return [
        'figure',
        figureAttrs,
        ['img', imgAttrs],
        ['figcaption', {}, caption]
      ];
    }
    return ['figure', figureAttrs, ['img', imgAttrs]];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setImageWidth:
        (width: string | null) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { width: normalizeWidth(width) || '100%' }),
      setImageAlign:
        (align: ImageAlign) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, {
            align: align === 'left' || align === 'right' ? align : 'center'
          }),
      insertParagraphAfterImage:
        (pos: number) =>
        ({ state, dispatch }) =>
          insertParagraphAfterImage(pos)({ state, dispatch })
    };
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => {
        const { selection } = this.editor.state;
        if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return false;
        return this.editor.commands.insertParagraphAfterImage(selection.from);
      }
    };
  },

  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        appendTransaction(_transactions, _oldState, state) {
          const tr = state.tr;
          tidyImageRows(tr);
          return tr.steps.length ? tr : null;
        },
        props: {
          handleDrop(view, event, slice, moved) {
            clearImageDropHint();
            clearImageDragPreview();
            return placeImageBeside(view, event, slice, moved);
          },
          handleDOMEvents: {
            mousedown(view, event) {
              openedText = openTextAtClick(view, event);
              return openedText;
            },
            mouseup(_view, event) {
              if (!openedText) return false;
              event.preventDefault();
              return true;
            },
            click(_view, event) {
              if (!openedText) return false;
              openedText = false;
              event.preventDefault();
              return true;
            },
            mousemove(view, event) {
              markTextGap(view, event);
              return false;
            },
            mouseleave(view) {
              view.dom.classList.remove('is-text-gap');
              return false;
            },
            dragstart(view, event) {
              const target = event.target;
              const figure =
                target instanceof Element && !target.closest('.rte-image-drag-preview')
                  ? target.closest('.rte-image-node')
                  : null;
              draggedFrom = figure ? imagePosFromDOM(view, figure) : null;
              if (draggedFrom != null) view.dom.classList.add('is-image-dragging');
              if (figure instanceof HTMLElement && draggedFrom != null) {
                setImageDragPreview(event as DragEvent, figure);
              }
              return false;
            },
            dragover(view, event) {
              moveImageDragPreview(event as DragEvent);
              showImageDropHint(view, event as DragEvent);
              return false;
            },
            drop(view) {
              view.dom.classList.remove('is-image-dragging');
              clearImageDropHint();
              clearImageDragPreview();
              return false;
            },
            dragend(view) {
              view.dom.classList.remove('is-image-dragging');
              draggedFrom = null;
              clearImageDropHint();
              clearImageDragPreview();
              return false;
            },
            pointerup(view) {
              view.dom.classList.remove('is-image-dragging');
              clearImageDragPreview();
              return false;
            }
          }
        }
      })
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }: NodeViewRendererProps) => {
      let currentNode: ProseMirrorNode = node;
      let menuLocked = false;
      const layout = (this.options.layout as ImageLayout) || 'column';

      const dom = document.createElement('figure');
      dom.className = `rte-image-node blog-figure rte-image-layout-${layout}`;
      dom.style.position = 'relative';
      dom.style.maxWidth = '100%';
      dom.style.boxSizing = 'border-box';

      const frame = document.createElement('div');
      frame.className = 'rte-image-frame';
      frame.style.position = 'relative';
      frame.style.lineHeight = '0';
      frame.style.width = '100%';

      const img = document.createElement('img');
      img.className = 'blog-image';
      img.src = currentNode.attrs['src'] || '';
      img.alt = currentNode.attrs['alt'] || currentNode.attrs['caption'] || '';
      img.title =
        currentNode.attrs['title'] ||
        currentNode.attrs['caption'] ||
        currentNode.attrs['alt'] ||
        '';
      img.draggable = false;
      img.style.borderRadius = '0.375rem';
      applyWidth(dom, img, currentNode.attrs['width'], layout, currentNode.attrs['align']);

      const captionWrap = document.createElement('div');
      captionWrap.className = 'rte-image-caption-wrap';
      captionWrap.setAttribute('contenteditable', 'false');

      const captionInput = document.createElement('input');
      captionInput.type = 'text';
      captionInput.className = 'rte-image-caption-input';
      captionInput.placeholder = 'Add a caption…';
      captionInput.value = String(currentNode.attrs['caption'] || '');
      captionInput.setAttribute('contenteditable', 'false');
      const syncCaptionPresence = () => {
        dom.classList.toggle('has-caption', captionInput.value.trim().length > 0);
      };
      syncCaptionPresence();

      const setMenuLocked = (active: boolean) => {
        menuLocked = active;
        if (active) {
          dom.classList.add('is-selected');
        }
      };

      const saveCaption = () => {
        const pos = currentPos(getPos);
        if (pos === null) return;
        const caption = captionInput.value.trim();
        const previous = String(currentNode.attrs['caption'] || '').trim();
        const existingAlt = String(currentNode.attrs['alt'] || '');
        const keepAlt = existingAlt && existingAlt !== previous ? existingAlt : '';
        const next = {
          caption: caption || null,
          alt: caption || keepAlt || null,
          title: caption || keepAlt || null
        };
        // Avoid setNodeSelection here — it steals focus from the caption field.
        editor.commands.command(({ tr, dispatch }) => {
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, {
              ...currentNode.attrs,
              ...next
            });
            dispatch(tr);
          }
          return true;
        });
        setMenuLocked(false);
      };

      captionInput.addEventListener('focus', () => setMenuLocked(true));
      captionInput.addEventListener('pointerdown', (event) => {
        // Keep ProseMirror from taking the click / clearing focus.
        event.stopPropagation();
        setMenuLocked(true);
      });
      captionInput.addEventListener('mousedown', (event) => {
        event.stopPropagation();
        setMenuLocked(true);
      });
      captionInput.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          captionInput.blur();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          captionInput.value = String(currentNode.attrs['caption'] || '');
          captionInput.blur();
        }
      });
      captionInput.addEventListener('keyup', (event) => {
        event.stopPropagation();
      });
      captionInput.addEventListener('keypress', (event) => {
        event.stopPropagation();
      });
      captionInput.addEventListener('input', (event) => {
        event.stopPropagation();
      });
      captionInput.addEventListener('blur', () => {
        // Snapshot first. Deselecting the photo rewrites the input from the
        // stored caption before this timeout runs, which put the old text back.
        const pending = captionInput.value;
        window.setTimeout(() => {
          if (document.activeElement === captionInput) return;
          captionInput.value = pending;
          saveCaption();
          syncCaptionPresence();
          if (!pending.trim()) dom.classList.remove('is-caption-editing');
        }, 0);
      });

      captionWrap.appendChild(captionInput);

      const toolbar = createImageToolbar(
        editor,
        getPos,
        () => {
          dom.classList.add('is-caption-editing');
          setMenuLocked(true);
          queueMicrotask(() => {
            captionInput.focus();
            captionInput.select();
          });
        },
        setMenuLocked
      );
      syncWidthButtons(toolbar, currentNode.attrs['width']);
      syncAlignButtons(toolbar, currentNode.attrs['align'], layout);

      const handle = document.createElement('span');
      handle.className = 'rte-image-handle';
      handle.title = 'Drag to resize';
      handle.setAttribute('contenteditable', 'false');

      let startX = 0;
      let startWidth = 0;
      let resizing = false;

      const containerWidth = () =>
        dom.parentElement?.clientWidth || editor.view.dom.clientWidth || 1;

      const onPointerMove = (event: PointerEvent) => {
        if (!resizing) return;
        const delta = event.clientX - startX;
        const nextPx = Math.min(containerWidth(), Math.max(80, startWidth + delta));
        const pct = Math.round((nextPx / containerWidth()) * 100);
        const clamped = Math.min(100, Math.max(10, pct));
        applyWidth(dom, img, `${clamped}%`, layout, currentNode.attrs['align']);
      };

      const stopResize = (event: PointerEvent) => {
        if (!resizing) return;
        resizing = false;
        handle.releasePointerCapture(event.pointerId);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', stopResize);

        const pct = Math.round((dom.getBoundingClientRect().width / containerWidth()) * 100);
        const width = `${Math.min(100, Math.max(10, pct))}%`;

        const pos = currentPos(getPos);
        if (pos !== null) {
          editor
            .chain()
            .setNodeSelection(pos)
            .updateAttributes('image', { width })
            .setNodeSelection(pos)
            .run();
        }
        setMenuLocked(false);
        reselect(editor, getPos);
      };

      handle.addEventListener('pointerdown', (event: PointerEvent) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuLocked(true);
        resizing = true;
        startX = event.clientX;
        startWidth = dom.getBoundingClientRect().width;
        handle.setPointerCapture(event.pointerId);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', stopResize);
      });

      frame.appendChild(img);
      frame.appendChild(toolbar);
      frame.appendChild(handle);
      dom.appendChild(frame);
      dom.appendChild(captionWrap);

      const showToolbar = () => {
        dom.classList.add('is-hovered');
      };
      const hideToolbar = () => {
        if (menuLocked || document.activeElement === captionInput) return;
        dom.classList.remove('is-hovered');
      };
      dom.addEventListener('mouseenter', showToolbar);
      dom.addEventListener('mouseleave', hideToolbar);
      dom.addEventListener('focusin', showToolbar);

      const isCaptionEvent = (event: Event) => {
        const target = event.target as Node | null;
        return !!target && (target === captionInput || captionWrap.contains(target));
      };

      return {
        dom,
        // Let the caption <input> own typing/focus; otherwise PM steals keys.
        stopEvent: (event) => {
          if (event.type.startsWith('drag') || event.type === 'drop') return false;
          if (isCaptionEvent(event)) return true;
          const target = event.target as Node | null;
          if (target && (toolbar.contains(target) || handle.contains(target))) return true;
          return false;
        },
        ignoreMutation: () => true,
        selectNode: () => {
          dom.classList.add('is-selected');
          syncWidthButtons(toolbar, currentNode.attrs['width']);
          syncAlignButtons(toolbar, currentNode.attrs['align'], layout);
        },
        deselectNode: () => {
          // Never reselect while the caption field is active — setNodeSelection
          // blurs the input and makes captions feel broken.
          if (menuLocked || document.activeElement === captionInput) {
            dom.classList.add('is-selected');
            return;
          }
          dom.classList.remove('is-selected');
        },
        update: (updatedNode) => {
          if (updatedNode.type.name !== 'image') return false;
          currentNode = updatedNode;
          img.src = updatedNode.attrs['src'] || '';
          img.alt = updatedNode.attrs['alt'] || updatedNode.attrs['caption'] || '';
          img.title =
            updatedNode.attrs['title'] ||
            updatedNode.attrs['caption'] ||
            updatedNode.attrs['alt'] ||
            '';
          applyWidth(dom, img, updatedNode.attrs['width'], layout, updatedNode.attrs['align']);
          syncWidthButtons(toolbar, updatedNode.attrs['width']);
          syncAlignButtons(toolbar, updatedNode.attrs['align'], layout);
          if (document.activeElement !== captionInput) {
            captionInput.value = String(updatedNode.attrs['caption'] || '');
          }
          syncCaptionPresence();
          if (menuLocked || document.activeElement === captionInput) {
            dom.classList.add('is-selected');
          }
          return true;
        },
        destroy: () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', stopResize);
          dom.removeEventListener('mouseenter', showToolbar);
          dom.removeEventListener('mouseleave', hideToolbar);
          dom.removeEventListener('focusin', showToolbar);
        }
      };
    };
  }
});
