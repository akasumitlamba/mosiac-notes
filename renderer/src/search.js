import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
export const searchKey = new PluginKey('mosaicSearch');
export function matches(doc, query) {
  const result = []; if (!query) return result;
  // Collect complete textblocks so a match can span bold/italic text nodes.
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    let text = ''; const positions = [];
    node.descendants((child, relative) => {
      if (child.isText) { for (let i = 0; i < child.text.length; i++) { text += child.text[i]; positions.push(pos + 1 + relative + i); } }
      else if (child.isLeaf) { text += '\n'; positions.push(pos + 1 + relative); }
    });
    let start = 0, index; const lower = text.toLocaleLowerCase(), term = query.toLocaleLowerCase();
    while ((index = lower.indexOf(term, start)) !== -1) { result.push({ from: positions[index], to: positions[index + query.length - 1] + 1 }); start = index + Math.max(1, query.length); }
    return false;
  }); return result;
}
export const Search = Extension.create({ name: 'mosaicSearch', addProseMirrorPlugins() { return [new Plugin({ key: searchKey, state: { init: () => '', apply: (tr, prev) => tr.getMeta(searchKey) ?? prev }, props: { decorations(state) { return DecorationSet.create(state.doc, matches(state.doc, searchKey.getState(state)).map(m => Decoration.inline(m.from, m.to, { class: 'search-match' }))); } } })]; } });
