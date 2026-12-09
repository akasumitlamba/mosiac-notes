import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
export const searchKey = new PluginKey('mosaicSearch');
export function matches(doc, query) {
  const result = []; if (!query) return result;
  const term = query.toLocaleLowerCase(); if (!term) return result;
  // Collect complete textblocks so a match can span bold/italic text nodes.
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    // Lower-case one character at a time: some characters (e.g. 'İ') grow when
    // lower-cased, so every code unit of the lowered text keeps its document range.
    let text = ''; const positions = [];
    node.descendants((child, relative) => {
      if (child.isText) {
        let offset = 0;
        for (const character of child.text) {
          const lowered = character.toLocaleLowerCase(), from = pos + 1 + relative + offset, to = from + character.length;
          for (let k = 0; k < lowered.length; k++) { text += lowered[k]; positions.push({ from, to }); }
          offset += character.length;
        }
      }
      else if (child.isLeaf) { text += '\n'; positions.push({ from: pos + 1 + relative, to: pos + 2 + relative }); }
    });
    let start = 0, index;
    while ((index = text.indexOf(term, start)) !== -1) { result.push({ from: positions[index].from, to: positions[index + term.length - 1].to }); start = index + term.length; }
    return false;
  }); return result;
}
export const Search = Extension.create({ name: 'mosaicSearch', addProseMirrorPlugins() { return [new Plugin({ key: searchKey, state: { init: () => '', apply: (tr, prev) => tr.getMeta(searchKey) ?? prev }, props: { decorations(state) { return DecorationSet.create(state.doc, matches(state.doc, searchKey.getState(state)).map(m => Decoration.inline(m.from, m.to, { class: 'search-match' }))); } } })]; } });
