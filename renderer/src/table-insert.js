import { icon } from './icons';
import './table-insert.css';

// A single pair of controls follows the active table, including in detached windows.
export function installTableInsertControls(editors) {
  let cell, editor, hovered = false;
  const controls = document.createElement('div');
  controls.className = 'table-insert-controls';
  controls.hidden = true;
  const buttons = {};
  for (const [axis, label] of [['row', 'Insert row below'], ['column', 'Insert column to the right']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-insert-' + axis;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = icon('Plus', 12);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (!cell?.isConnected || !editor?.isEditable) return hide();
      const pos = editor.view.posAtDOM(cell, 0) + 1;
      const chain = editor.chain().focus().setTextSelection(pos);
      if (axis === 'row') chain.addRowAfter().run();
      else chain.addColumnAfter().run();
      fromSelection();
    });
    controls.append(button);
    buttons[axis] = button;
  }
  document.body.append(controls);

  function hide() {
    controls.hidden = true;
    cell = editor = null;
    hovered = false;
  }
  function fromSelection() {
    const anchor = window.getSelection()?.anchorNode;
    show((anchor?.parentElement)?.closest('td,th'));
  }
  function show(target) {
    const note = target?.closest('.note-card');
    if (!note || !target.closest('.tiptap') || document.querySelector('dialog[open]')) return hide();
    editor = editors.get(note.dataset.cardId);
    if (!editor?.isEditable) return hide();
    cell = target;
    position();
  }
  function position() {
    if (!cell?.isConnected || document.querySelector('dialog[open]')) return hide();
    const table = cell.closest('table').getBoundingClientRect();
    const bounds = cell.getBoundingClientRect();
    const viewport = cell.closest('.editor-scroll').getBoundingClientRect();
    const wrapper = cell.closest('.tableWrapper')?.getBoundingClientRect() || viewport;
    const top = Math.max(viewport.top, wrapper.top, 0);
    const left = Math.max(viewport.left, wrapper.left, 0);
    const right = Math.min(viewport.right, wrapper.right, innerWidth);
    const bottom = Math.min(viewport.bottom, wrapper.bottom, innerHeight);
    if (bounds.bottom <= top || bounds.top >= bottom || bounds.left >= right || bounds.right <= left) return hide();
    controls.hidden = false;
    buttons.row.style.setProperty('--insert-line', Math.max(0, Math.min(right, table.right) - Math.max(left, table.left)) + 'px');
    buttons.column.style.setProperty('--insert-line', Math.max(0, Math.min(bottom, table.bottom) - Math.max(top, table.top)) + 'px');
    place(buttons.row, Math.max(left, table.left) - 6, bounds.bottom, bounds.bottom <= bottom);
    place(buttons.column, bounds.right, Math.max(top, table.top) - 6, bounds.right <= right);
  }
  function place(button, x, y, visible) {
    button.hidden = !visible;
    button.style.left = Math.max(10, Math.min(x, innerWidth - 10)) + 'px';
    button.style.top = Math.max(10, Math.min(y, innerHeight - 10)) + 'px';
  }
  document.addEventListener('pointerover', event => {
    if (controls.contains(event.target)) return;
    const target = event.target.closest?.('.tiptap td,.tiptap th');
    hovered = Boolean(target);
    if (target) show(target);
    else if (!controls.hidden) {
      // The gap between the table and its buttons is traversable while editing.
      if (!cell?.closest('.note-card')?.contains(event.target)) hide();
    }
  });
  document.addEventListener('selectionchange', () => {
    if (!hovered && !controls.contains(document.activeElement)) fromSelection();
  });
  document.addEventListener('pointerdown', event => {
    if (!controls.contains(event.target) && !event.target.closest('.tiptap td,.tiptap th')) hide();
  }, true);
  document.addEventListener('focusin', event => {
    if (!controls.contains(event.target) && !event.target.closest('.tiptap')) hide();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide();
    else if (event.target.closest('.tiptap')) hovered = false;
  });
  document.addEventListener('scroll', () => { if (!controls.hidden) position(); }, true);
  window.addEventListener('resize', () => { if (!controls.hidden) position(); });
}
