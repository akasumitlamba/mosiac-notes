import {installTableInsertControls} from './table-insert';
import {mediaDropPlacement} from './media-view';
import {collapseLayout,resizeLayout,expandBulkLayout,overlaps} from './note-layout';
import {installTooltips} from './tooltips';
import {sanitizeHTML} from './sanitize';
import {CompactText} from './compact-text';
import brandLogo from '../assets/icon.png';
import { GridStack, Utils as GridUtils } from 'gridstack';
import 'gridstack/dist/gridstack.css';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {TextStyleKit} from '@tiptap/extension-text-style';
import NoteImage from './note-image';
import {ListStyle,hierarchicalCss} from './list-style';
import {Flowchart,openFlowchart,diagramIsOpen,diagramAction,preserveDiagramDraft} from './flowchart';
import {DOMSerializer} from '@tiptap/pm/model';
import {AllSelection,TextSelection} from '@tiptap/pm/state';
import { TableKit } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import { initialState, makeNote, normalize, palette, uid, dateKey, moveTask } from './model';
import { Search, searchKey, matches } from './search';
import { icon } from './icons';
import './style.css';
import './compact.css';
import './refinements.css';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const btn = (name, label, action, extra = '') => `<button type="button" title="${esc(label)}" aria-label="${esc(label)}" data-action="${action}" ${extra}>${icon(name)}</button>`;
const bridge = window.desktop;
const detachedId=new URLSearchParams(location.search).get('detached');
const detachedVisualScale=Math.max(.25,Math.min(2,Number(new URLSearchParams(location.search).get('visualScale'))||1));
const dirtyNotes=new Set();
let noteDragIntent=null;
document.addEventListener('mousedown',event=>{const header=event.target.closest('.note-heading');if(!grid||!header||event.target.closest('button,input,a')||focusedNoteId||detachedId)return;const el=header.closest('.grid-stack-item');if(!el||state.notes.find(n=>n.id===el.gridstackNode?.id)?.positionLocked)return;noteDragIntent={id:el.gridstackNode.id,x:event.clientX,lastX:event.clientX,layout:layoutItems()};},true);
let resizeIntent=null;
document.addEventListener('mousedown',event=>{const h=event.target.closest('.ui-resizable-handle');if(!h)return;const ws=document.querySelector('#workspace');resizeIntent={x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,scrollLeft:ws?.scrollLeft||0,scrollTop:ws?.scrollTop||0,direction:[...h.classList].find(c=>/^ui-resizable-[nesw]+$/.test(c))?.replace('ui-resizable-','')||'se'};},true);
document.addEventListener('mousemove',event=>{if(noteDragIntent)noteDragIntent.lastX=event.clientX;if(resizeIntent){resizeIntent.lastX=event.clientX;resizeIntent.lastY=event.clientY;}},true);
// Grid resizing scrolls the canvas only while the dragged edge is growing past the
// visible area, at a gentle speed. Shrinking a note never scrolls.
GridUtils.updateScrollResize=event=>{
 const scroller=document.querySelector('#workspace'),direction=resizeIntent?.direction||'';if(!scroller||!resizeIntent)return;
 const rect=scroller.getBoundingClientRect(),zone=28,y=event.clientY-rect.top,x=event.clientX-rect.left,speed=depth=>Math.min(12,Math.max(2,Math.round(depth/3)));
 if(direction.includes('s')&&event.clientY>resizeIntent.y&&y>scroller.clientHeight-zone)scroller.scrollTop+=speed(y-(scroller.clientHeight-zone));
 else if(direction.includes('n')&&event.clientY<resizeIntent.y&&y<zone)scroller.scrollTop-=speed(zone-y);
 if(direction.includes('e')&&event.clientX>resizeIntent.x&&x>scroller.clientWidth-zone)scroller.scrollLeft+=speed(x-(scroller.clientWidth-zone));
 else if(direction.includes('w')&&event.clientX<resizeIntent.x&&x<zone)scroller.scrollLeft-=speed(zone-x);
};
let grid, gridReady = false, windowTheme, focusedNoteId = null, replaceTargetId = null, detachedChromeKey = null;
let state, editors = new Map(), cards = new Map(), timer, saveBlocked = false, storagePath = '', daysBefore = 1, daysAfter = 2, plannerAnchor = dateKey(), findIndex = -1, toastTimer;
const loaded = bridge ? await bridge.load() : { data: JSON.parse(localStorage.getItem('mosaic-dev') || 'null') };
state = normalize(loaded.data || initialState()); storagePath = loaded.path || 'Browser preview storage'; saveBlocked = !!loaded.error;
document.querySelector('#app').innerHTML = `
<div class="toolbar" role="toolbar" aria-label="Text formatting"><span class="compact-brand" title="Mosaic Notes"><img class="brandmark" src="${brandLogo}" alt="" draggable="false"><span class="product-wordmark">Mosaic Notes</span><span class="brand-separator">·</span><button id="canvas-selector" data-action="canvas-menu" title="Select canvas" aria-label="Select canvas" aria-haspopup="menu"><span id="canvas-name">Canvas 1</span>${icon('ChevronDown',12)}</button>${detachedId?`<span class="detached-caption note-heading" data-card-id="${detachedId||''}"><span class="note-label detached-label" data-id="${detachedId||''}" tabindex="0"></span><input class="note-title" aria-label="Note title" data-id="${detachedId||''}" hidden maxlength="180"></span>`:""}</span><div class="toolgroup file-group">${btn('FolderOpen','File','file-menu','aria-haspopup="menu"')}</div><div class="toolgroup style-group"><select id="heading" aria-label="Text style"><option value="0">Normal text</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option></select></div><div class="toolgroup font-group"><select id="font-family" aria-label="Font family" title="Font family">${['Segoe UI','Georgia','Consolas','Arial'].map(f=>`<option>${f}</option>`).join('')}</select><span class="font-size-combo"><input id="font-size" type="number" aria-label="Font size" title="Font size in pixels" min="8" max="96" step="1" value="16">${btn('ChevronDown','Choose font size','font-size-menu','class="font-size-arrow" aria-haspopup="menu"')}</span>${btn('AArrowDown','Decrease font size','font-smaller', 'class="font-step"')}${btn('AArrowUp','Increase font size','font-larger', 'class="font-step"')}</div><div class="toolgroup core-format">${btn('Bold','Bold (Ctrl+B)','bold')}${btn('Italic','Italic (Ctrl+I)','italic')}${btn('Underline','Underline (Ctrl+U)','underline')}${btn('Strikethrough','Strikethrough','strike')}</div><div class="toolgroup lists-group"><button data-action="lists-menu" title="Lists and numbering" aria-label="Lists and numbering" aria-haspopup="menu">${icon('List',15)}${icon('ChevronDown',10)}</button></div><div class="toolgroup insert-group">${btn('Link','Insert or edit link','link')}${btn('Table','Table options','table')}${btn('RemoveFormatting','Clear formatting','clear')}</div>${btn('MoreHorizontal','More formatting','format-menu','class="format-overflow" aria-haspopup="menu"')}<div class="toolbar-end">${btn('Pin','Always on top','pin-note','class="pin-note" aria-pressed="false"')}${btn('PanelsTopLeft','Return to canvas','detach-note',`class="return-to-canvas" data-id="${detachedId||''}"`)}<button hidden id="exit-note-fullscreen" data-action="exit-note-fullscreen" title="Exit fullscreen note (Esc)" aria-label="Exit fullscreen note (Esc)">${icon('Minimize',15)}<span>Exit fullscreen</span></button><button id="flowchart-button" data-action="flowchart" title="Draw a flowchart" aria-label="Draw a flowchart">${icon('Workflow',15)}</button>${btn('Undo2','Undo (Ctrl+Z)','undo')}${btn('Redo2','Redo (Ctrl+Y)','redo')}${btn('Search','Find and replace (Ctrl+F)','find')}<button class="new-chart-button" data-action="new-flowchart" aria-label="New flowchart note" title="New flowchart note">${icon('Workflow',15)}</button><button class="primary" data-action="new" title="New note (Ctrl+N)" aria-label="New note (Ctrl+N)"><span>New Note</span>${icon('Plus',16)}</button>${btn('Settings2','Settings','settings')}</div><div class="fullscreen-window-controls">${btn('Minus','Minimize window','window-minimize')}${btn(detachedId?'Square':'Copy',detachedId?'Maximize window':'Restore window','window-restore')}${btn('X','Close window','window-close')}</div></div>
<div id="findbar" hidden><span>Find labels & contents</span><input id="find-input" aria-label="Find text" placeholder="Find text"><span id="match-count">0 matches</span>${btn('ChevronLeft','Previous match','find-prev')}${btn('ChevronRight','Next match','find-next')}<span id="replace-controls" hidden><input id="replace-input" aria-label="Replace with" placeholder="Replace with"><button data-action="replace">Replace</button><button data-action="replace-all">Replace all</button><label class="replace-scope"><input type="checkbox" id="replace-all-notes"> Replace in all notes</label><span id="replace-context"></span></span>${btn('X','Close find','find-close')}</div>
<main><section id="workspace" tabindex="0" aria-label="Note workspace"><div id="canvas-surface"><div id="note-grid" class="grid-stack"></div></div></section><div id="resize-planner" role="separator" tabindex="0" aria-label="Resize planner with left and right arrows" aria-orientation="vertical"></div><aside id="planner" aria-label="Daily planner"><div class="planner-heading"><div><div class="eyebrow">ONE DAY AT A TIME</div><h2>Daily planner</h2></div><button class="planner-close" data-action="planner" title="Hide daily planner" aria-label="Hide daily planner">${icon('PanelRightClose',15)}</button></div><div class="planner-summary"><span id="today-progress"></span></div><div class="planner-jump"><label for="jump-day">Jump to date</label><input type="date" id="jump-day" aria-label="Jump to day" value="${dateKey()}"><button data-action="today" title="Go to today" aria-label="Go to today">Today</button></div><div class="planner-navigation"><button data-action="earlier">${icon('ChevronLeft',13)} Earlier days</button><button data-action="planner-reset" title="Default: yesterday, today and the next two days">${icon('House',13)} Default</button><button data-action="later">Later days ${icon('ChevronRight',13)}</button></div><div class="planner-scroll" id="planner-scroll"><div id="days"></div></div><div class="planner-foot">${icon('GripVertical',14)} Drag tasks to another day</div></aside><aside id="planner-rail" aria-label="Collapsed daily planner" hidden><button class="planner-reopen" data-action="planner" title="Show daily planner" aria-label="Show daily planner"><span>To do</span>${icon('ChevronLeft',14)}</button></aside></main>
<footer><span id="note-stats"></span><span id="canvas-zoom-controls"><button id="revert-arrangement" data-action="revert-arrangement" hidden>Revert layout</button><button id="arrange-canvas" data-action="arrange" title="Arrange notes evenly" aria-label="Arrange notes evenly">${icon('Grid2X2',12)}<span>Arrange evenly</span></button>${btn('Minus','Zoom canvas out (Ctrl+-)','canvas-zoom-out')}<button id="canvas-zoom-value" data-action="canvas-zoom-reset" title="Reset canvas zoom (Ctrl+0)">100%</button>${btn('Plus','Zoom canvas in (Ctrl++)','canvas-zoom-in')}</span><span class="save-state" role="status">${icon('HardDrive',12)}<span id="save-status">Saved on this PC</span></span></footer><div id="toast" role="status" hidden></div><div id="popup" hidden></div><dialog id="modal"></dialog><input type="file" id="browser-import" accept=".txt,.md,.html,.htm,.mosaic" multiple hidden>`;

function toast(text) { clearTimeout(toastTimer); $('#toast').textContent = text; $('#toast').hidden = false; toastTimer = setTimeout(() => $('#toast').hidden = true, 4500); }
let lastSaveDurable=false;
let pendingSave = Promise.resolve();
let editRevision = 0;
function saveNow() {
  const save = pendingSave.then(persistWorkspace);
  pendingSave = save.catch(() => false);
  return save;
}
async function persistWorkspace() {
  clearTimeout(timer); if (saveBlocked) { $('#save-status').textContent = 'Save paused — restore a backup'; return false; }
  lastSaveDurable=false;
  const revision = editRevision;
  try {
    const result = bridge ? await bridge.save(state,[...dirtyNotes]) : (localStorage.setItem('mosaic-dev', JSON.stringify(state)), { ok: true });
    lastSaveDurable=!!result.workspaceSaved||!!result.ok;
    if(result.files)applyFilePaths(result.files);
    if (!result.ok) throw new Error(result.error);
    if (revision !== editRevision) {
      clearTimeout(timer);
      timer = setTimeout(saveNow, 0);
      return true;
    }
    if(result.notes)for(const note of result.notes)applyRemoteNote(note,true);
    dirtyNotes.clear();$('#save-status').textContent = 'Saved on this PC'; $('.save-state').classList.remove('error'); return true;
  } catch (error) { $('#save-status').textContent = 'Could not save'; $('.save-state').classList.add('error'); toast('Save failed: ' + error.message); return false; }
}
function changed() { editRevision++; $('#save-status').textContent = 'Saving…'; clearTimeout(timer); timer = setTimeout(saveNow, 220); }
window.addEventListener('blur',()=>{if(dirtyNotes.size)saveNow();});
bridge?.onFlush(async quitting => {
  if (diagramIsOpen() && (!quitting || !preserveDiagramDraft())) {
    toast('Close the flowchart editor before closing this window.');
    await bridge.flushComplete(false);
    return;
  }
  rememberCanvasView();
  $$('.note-title:not([hidden])').forEach(input => finishRename(input));
  const saved = await saveNow();
  await bridge.flushComplete(saved || saveBlocked || lastSaveDurable);
});
function activeEditor() { return editors.get(state.active); }
function activeNote() { return state.notes.find(n => n.id === state.active); }
function applyFilePaths(files){for(const note of [...state.notes,...state.trash]){if(files[note.id])note.filePath=files[note.id];const label=$(`[data-card-id="${note.id}"] .note-label`);if(label)label.title=`Double-click to rename; drag to move${note.filePath?'\n'+note.filePath:''}`;}}
function updateHeaderButtons(){
  for(const note of state.notes){const card=cards.get(note.id);if(!card)continue;
    const full=$('[data-action="fullscreen-note"]',card);if(full){const focused=focusedNoteId===note.id;full.innerHTML=icon(focused?'Minimize':'Maximize',15);full.title=focused?'Exit fullscreen note':'Fullscreen note';full.setAttribute('aria-label',full.title);}
    const collapse=$('[data-action="collapse-note"]',card);if(collapse){collapse.innerHTML=icon(note.collapsed?'UnfoldVertical':'FoldVertical',15);collapse.title=note.collapsed?'Expand note':'Collapse note';collapse.setAttribute('aria-label',collapse.title);collapse.setAttribute('aria-expanded',String(!note.collapsed));collapse.disabled=focusedNoteId===note.id;}
  }
}
function layoutItems(){return grid.engine.nodes.map(n=>({id:n.id,x:n.x,y:n.y,w:n.w,h:n.h,locked:!!state.notes.find(note=>note.id===n.id)?.positionLocked}));}
function applyNoteLayout(items){
 const ready=gridReady;gridReady=false;
 grid.load(items.map(n=>({...n,locked:false,noMove:false,noResize:!!state.notes.find(note=>note.id===n.id)?.collapsed,minW:8,minH:state.notes.find(note=>note.id===n.id)?.collapsed?2:4})),false);
 for(const n of items){const el=$('[gs-id="'+n.id+'"]');if(el)grid.update(el,{locked:n.locked,noMove:n.locked});}
 gridReady=ready;captureGrid();
}
function toggleNoteCollapse(id){
 const note=state.notes.find(n=>n.id===id);if(!note||!grid)return;
 if(focusedNoteId===id)exitNoteFullscreen();if(!note.collapsed)editors.get(id)?.commands.blur();
 const el=$('[gs-id="'+id+'"]'),node=el?.gridstackNode;if(!node)return;
 if(!note.collapsed)note.expandedHeight=node.h;
 const result=collapseLayout(layoutItems(),id,note.collapsed?Math.max(4,note.expandedHeight||16):2,note.collapseLayout);
 if(note.collapsed&&result.items.find(n=>n.id===id)?.h<4){toast('There is not enough free space to expand this note without moving a locked note.');return;}
 note.collapsed=!note.collapsed;note.collapseLayout=result.snapshot;el.classList.toggle('note-collapsed',note.collapsed);applyNoteLayout(result.items);
 currentCanvas().manualGrid=true;updateHeaderButtons();changed();
}
function currentCanvas(){return state.canvases.find(c=>c.id===state.activeCanvas)||state.canvases[0];}
function canvasNotes(){return state.notes.filter(n=>n.canvasId===state.activeCanvas);}
function renderedIds() { return detachedId?[detachedId]:canvasNotes().map(n => n.id); }
function activate(id, focus = false) {
  if (!state.notes.some(n => n.id === id)) return;
  const targetNote=state.notes.find(n=>n.id===id);if(!detachedId&&targetNote.canvasId!==state.activeCanvas)switchCanvas(targetNote.canvasId);
  state.active = id; if (!state.visible.includes(id)) state.visible.push(id);
  if (!$(`[data-card-id="${id}"]`)) renderWorkspace();
   updateActive(); changed();
  if (focus) { if(activeNote().collapsed)toggleNoteCollapse(id);editors.get(id)?.commands.focus(); $(`[data-card-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
function updateActive() {
  $$('.note-card').forEach(el => el.classList.toggle('active', el.dataset.cardId === state.active));
  const editor = activeEditor(); if (!editor) return;
  ['bold','italic','underline','strike'].forEach(name => $(`[data-action="${name}"]`).classList.toggle('pressed', editor.isActive(name)));
  const style=editor.getAttributes('textStyle');
  $('#font-family').value=style.fontFamily?.replace(/[\"']/g,'')||state.settings.font;
  if(document.activeElement!==$('#font-size'))$('#font-size').value=parseFloat(style.fontSize)||state.settings.fontSize;
  const level = [1,2,3].find(level => editor.isActive('heading', { level })); $('#heading').value = String(level || 0);
  const text = editor.getText(); const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
  $('#note-stats').textContent = `${activeNote().title || 'Untitled note'}  ·  ${words.toLocaleString()} words  ·  ${text.length.toLocaleString()} characters`;
  if (!$('#findbar').hidden) updateSearch(false);
  if(detachedId)updateDetachedChrome();
}
function showPinned(button,enabled){button.setAttribute('aria-pressed',String(enabled));button.innerHTML=icon(enabled?'PinOff':'Pin',15);button.title=enabled?'Disable always on top':'Always on top';button.setAttribute('aria-label',button.title);}
function noteLinksEnabled(note){return note?.hyperlinksEnabled!==false;}
function pasteHtmlForNote(html,note){const clean=sanitizeHTML(html);if(noteLinksEnabled(note))return clean;const template=document.createElement('template');template.innerHTML=clean;for(const anchor of template.content.querySelectorAll('a'))anchor.replaceWith(document.createTextNode(anchor.textContent||''));return template.innerHTML;}
function refreshNoteLinks(id){const note=state.notes.find(n=>n.id===id),card=cards.get(id),editor=editors.get(id);if(!note)return;card?.classList.toggle('hyperlinks-disabled',!noteLinksEnabled(note));if(card){let indicator=card.querySelector('.hyperlinks-off-indicator');if(!noteLinksEnabled(note)&&!indicator){indicator=document.createElement('span');indicator.className='hyperlinks-off-indicator';indicator.setAttribute('aria-label','Hyperlinks disabled');indicator.dataset.tooltip='Hyperlinks disabled';indicator.innerHTML=icon('Unlink',14);card.querySelector('.note-label')?.after(indicator);}else if(noteLinksEnabled(note))indicator?.remove();}for(const link of editor?.view.dom.querySelectorAll('a')||[]){link.removeAttribute('title');if(noteLinksEnabled(note)){link.dataset.tooltip='Hold Ctrl and click to open';link.removeAttribute('tabindex');}else{link.removeAttribute('data-tooltip');link.removeAttribute('aria-describedby');link.setAttribute('tabindex','-1');}}}
function inQuickAccess(note){return Number.isFinite(note?.quickAccess);}
function quickAccessButton(n){const on=inQuickAccess(n);return btn('Star',on?'Remove from Quick Access':'Add to Quick Access','quick-access-note',`data-id="${n.id}" class="quick-access-toggle${on?' is-on':''}" aria-pressed="${on}"`);}
function refreshQuickAccessButtons(id){const note=state.notes.find(n=>n.id===id);if(!note)return;for(const button of $$(`.note-heading [data-action="quick-access-note"][data-id="${id}"]`)){const holder=document.createElement('div');holder.innerHTML=quickAccessButton(note);button.replaceWith(holder.firstElementChild);}}
function noteCardHtml(n){
  return `<div class="grid-stack-item ${n.collapsed?'note-collapsed':''} ${n.positionLocked?'note-position-locked':''}" gs-id="${n.id}"><article class="grid-stack-item-content note-card" data-card-id="${n.id}" style="--note-color:${n.color};--note-heading-ink:${foreground(n.color)}"><div class="note-heading"><span class="card-grip" title="Drag to move note">${icon('GripVertical',14)}</span><span class="note-label" tabindex="0" data-id="${n.id}" title="Double-click to rename; drag to move">${esc(n.title || 'Untitled note')}</span><input hidden class="note-title" aria-label="Note title" data-id="${n.id}" value="${esc(n.title)}" placeholder="Untitled note" maxlength="180">${btn(n.collapsed?'UnfoldVertical':'FoldVertical',n.collapsed?'Expand note':'Collapse note','collapse-note', `data-id="${n.id}" aria-expanded="${!n.collapsed}"`)}${btn('Maximize','Fullscreen note','fullscreen-note', `data-id="${n.id}" class="note-fullscreen-button"`)}${btn('PictureInPicture2',detachedId?'Return to canvas':'Detach note','detach-note', `data-id="${n.id}"`)}${quickAccessButton(n)}${btn(n.positionLocked?'Lock':'LockOpen',n.positionLocked?'Unlock position':'Lock position','lock-note',`data-id="${n.id}" aria-pressed="${!!n.positionLocked}"`)}</div><div class="editor-scroll"><div class="editor" id="editor-${n.id}"></div></div></article></div>`;
}
function renderWorkspace() {
  if(focusedNoteId)exitNoteFullscreen();
  for (const [id, editor] of editors) {
    if (!state.notes.some(n => n.id === id)) { editor.destroy(); editors.delete(id); cards.delete(id); }
  }
  gridReady = false;
  grid?.destroy(false); grid = null;
  const ids = renderedIds();
  $('#note-grid').innerHTML = ids.map(id => {
    const n = state.notes.find(n => n.id === id);
    return noteCardHtml(n);
  }).join('');
  for (const id of state.notes.map(n=>n.id)) {
    let placeholder=$(`.note-card[data-card-id="${id}"]`);
    if(cards.has(id)){if(placeholder)placeholder.replaceWith(cards.get(id));continue;}
    if(!placeholder){const holder=document.createElement('div');holder.innerHTML=noteCardHtml(state.notes.find(n=>n.id===id));placeholder=$('.note-card',holder);}
    cards.set(id, placeholder);
    const note = state.notes.find(n => n.id === id);
    const editor = new Editor({ element: $('.editor',placeholder), extensions: [StarterKit.configure({ heading: { levels: [1,2,3] }, link: { openOnClick: false, autolink: true, shouldAutoLink:()=>noteLinksEnabled(note),linkOnPaste:false, protocols: ['https', 'http', 'mailto'] } }), TextStyleKit,CompactText,ListStyle, NoteImage.configure({allowBase64:true}), Flowchart, TableKit.configure({ table: { resizable: true, lastColumnResizable: false } }), Placeholder.configure({ placeholder: 'Let your thoughts land here…' }), Search], content: note.doc,
      editorProps: { transformPastedHTML:html=>pasteHtmlForNote(html,note), attributes: { 'aria-label': `Contents of ${note.title}`, spellcheck: 'true' }, handleDOMEvents:{click:(_view,event)=>{if(event.target.closest('a')){event.preventDefault();if(noteLinksEnabled(note)&&event.ctrlKey)openLink(event.target.closest('a').href);}},auxclick:(_view,event)=>{if(event.target.closest('a')){event.preventDefault();return true;}},keydown:(_view,event)=>{if(!noteLinksEnabled(note)&&event.target.closest('a')&&['Enter',' '].includes(event.key)){event.preventDefault();return true;}},copy:(_view,event)=>{const selected=editors.get(id)?.state.selection.node;if(editors.get(id)?.state.selection.empty)return false;event.preventDefault();state.active=id;copySelection(false).catch(error=>toast(error.message));return true;},cut:(_view,event)=>{const selected=editors.get(id)?.state.selection.node;if(!selected||!['image','flowchart'].includes(selected.type.name))return false;event.preventDefault();state.active=id;copySelection(true).catch(error=>toast(error.message));return true;}}, handleKeyDown:(_view,event)=>{const e=editors.get(id);if(event.key==='Enter'&&!event.shiftKey&&e&&(e.isActive('bulletList')||e.isActive('orderedList'))){const marks=e.state.storedMarks||e.state.selection.$from.marks();const split=e.chain().splitListItem('listItem').command(({tr})=>{tr.ensureMarks(marks);return true;}).run();if(split){event.preventDefault();return true;}}if(event.key==='Tab'&&e&&(e.isActive('bulletList')||e.isActive('orderedList'))){const changed=event.shiftKey?e.commands.liftListItem('listItem'):e.commands.sinkListItem('listItem');if(changed){event.preventDefault();return true;}}return false;}, handlePaste:(_view,event)=>{if(event.clipboardData?.getData('text/html')||event.clipboardData?.getData('text/plain'))return false;const file=[...(event.clipboardData?.files||[])].find(f=>/^image\/(png|jpeg|gif|webp)$/.test(f.type));if(!file)return false;event.preventDefault();fileDataUrl(file).then(src=>insertImage(editors.get(id),src)).catch(error=>toast(error.message));return true;}, handleClick: (view,pos,event) => {if(event.button===0&&view.state.selection instanceof AllSelection&&!event.target.closest('img,.flowchart-node'))view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))));const a = event.target.closest('a'); if(a&&!noteLinksEnabled(note)){event.preventDefault();return false;}if(a){event.preventDefault();return !!event.ctrlKey;} return false; } },
      onFocus: () => { if (state.active !== id) { state.active = id;  changed(); } updateActive(); },
      onSelectionUpdate: () => { if (state.active === id) updateActive(); },
      onUpdate: ({ editor }) => { note.doc = editor.getJSON(); note.updated = Date.now(); dirtyNotes.add(id);refreshNoteLinks(id);updateMediaOnly(id);changed(); updateActive(); }
    }); editors.set(id, editor);
  }
  state.notes.forEach(n=>{updateMediaOnly(n.id);refreshNoteLinks(n.id);});applyLayout(); mountGrid(); updateActive();updateHeaderButtons();updateCanvasTitle();
}
function applyLayout() {
  document.documentElement.dataset.theme = state.settings.theme;
  if (windowTheme !== state.settings.theme) { windowTheme = state.settings.theme; bridge?.windowTheme(windowTheme); }
  document.documentElement.style.setProperty('--workspace-bg', state.settings.background);
  document.documentElement.style.setProperty('--editor-font', `'${state.settings.font}'`);
  document.documentElement.style.setProperty('--editor-size', state.settings.fontSize + 'px');
  document.documentElement.style.setProperty('--planner-width', state.settings.plannerWidth + 'px');
  $('main').classList.toggle('no-planner', !state.settings.planner);
  document.documentElement.classList.toggle('quick-access-off', state.settings.quickAccess===false);
  $('#planner-rail').hidden=!!state.settings.planner;$('.planner-reopen').hidden=!!state.settings.planner;document.body.classList.toggle('planner-is-open',!!state.settings.planner);
  state.layout = 'grid'; state.visible = state.notes.map(n=>n.id);

}
function updateMediaOnly(id){const note=state.notes.find(n=>n.id===id),content=note?.doc?.content||[],media=content.filter(n=>['image','flowchart'].includes(n.type));cards.get(id)?.classList.toggle('media-only-note',media.length===1&&content.every(n=>['image','flowchart'].includes(n.type)||n.type==='paragraph'&&!n.content?.length));}
async function fitNoteToContent(id,automatic=false){
 if(detachedId)return;const note=state.notes.find(n=>n.id===id);if(!note)return;if(focusedNoteId)exitNoteFullscreen();if(note.collapsed){if(automatic)return;toggleNoteCollapse(id);if(note.collapsed)return;}
 const item=$('[gs-id="'+id+'"]'),node=item?.gridstackNode,root=editors.get(id)?.view.dom;if(!node||!root)return;const initial={x:node.x,y:node.y,w:node.w,h:node.h};await Promise.all([...root.querySelectorAll('img')].map(image=>image.decode().catch(()=>{})));
 const current=item.gridstackNode;if(!current||!root.isConnected||!root.offsetWidth)return;if(automatic&&['x','y','w','h'].some(key=>current[key]!==initial[key]))return;const rect=root.getBoundingClientRect(),scale=rect.width/root.offsetWidth,style=getComputedStyle(root),children=[...root.children].filter(el=>!el.classList.contains('ProseMirror-gapcursor')),bottom=Math.max(rect.top,...children.map(el=>el.getBoundingClientRect().bottom+(parseFloat(getComputedStyle(el).marginBottom)||0)*scale)),scroll=root.closest('.editor-scroll'),scrollStyle=getComputedStyle(scroll),header=$('.note-heading',item),height=header.getBoundingClientRect().height/scale+(bottom-rect.top)/scale+(parseFloat(style.paddingBottom)||0)+(parseFloat(scrollStyle.paddingTop)||0)+(parseFloat(scrollStyle.paddingBottom)||0)+4;
 applyNoteLayout(resizeLayout(layoutItems(),id,{x:current.x,y:current.y,w:current.w,h:Math.max(4,Math.ceil(height/20))},'s'));note.expandedHeight=item.gridstackNode.h;changed();
}
let arrangementUndo;
function clearArrangementUndo(){
 if(arrangementUndo)clearTimeout(arrangementUndo.timer);
 arrangementUndo=null;
 $('#revert-arrangement').hidden=true;
}
function sameArrangement(items,expected){
 return items.length===expected.size&&items.every(item=>{
  const prior=expected.get(item.id);
  return prior&&item.x===prior.x&&item.y===prior.y&&item.w===prior.w&&item.h===prior.h&&item.locked===prior.locked;
 });
}
function revertArrangement(){
 const undo=arrangementUndo;
 clearArrangementUndo();
 if(!undo||undo.canvas!==currentCanvas()||Date.now()>=undo.expires||!sameArrangement(layoutItems(),undo.after))return;
 undo.canvas.bulkLayout=undo.bulkLayout;
 undo.canvas.bulkAfter=undo.bulkAfter;
 for(const note of canvasNotes())note.collapseLayout=undo.collapseLayouts.get(note.id);
 applyNoteLayout(undo.before);
 $('#workspace').scrollTo(undo.scrollX*undo.canvas.zoom,undo.scrollY*undo.canvas.zoom);
 rememberCanvasView();
 changed();
}
function arrangeCanvasNotes(){
 if(focusedNoteId)exitNoteFullscreen();
 const canvas=currentCanvas(),notes=canvasNotes(),width=Math.max(160,($('#workspace').clientWidth-10)/(canvas.zoom||1)),across=width<610?1:width>1400?3:Math.min(2,notes.length||1),span=Math.max(8,Math.floor(width/20/across)),height=Math.max(9,Math.floor(($('#workspace').clientHeight-12)/(canvas.zoom||1)/20/Math.ceil(Math.max(1,notes.length)/across))),before=layoutItems(),placed=before.filter(n=>n.locked);
 let index=0;for(const note of notes.filter(n=>!n.positionLocked)){const item={id:note.id,x:index%across*span,y:Math.floor(index/across)*height,w:Math.max(8,span-1),h:note.collapsed?2:height-1,locked:false};while(placed.some(n=>overlaps(item,n)))item.y=Math.max(...placed.filter(n=>overlaps(item,n)).map(n=>n.y+n.h))+1;placed.push(item);index++;}
 const previous=arrangementUndo;
 const repeat=previous?.canvas===canvas&&Date.now()<previous.expires&&sameArrangement(before,previous.after);
 const undo=repeat?previous:{
  canvas,before,bulkLayout:canvas.bulkLayout,bulkAfter:canvas.bulkAfter,
  collapseLayouts:new Map(notes.map(n=>[n.id,n.collapseLayout])),
  scrollX:$('#workspace').scrollLeft/canvas.zoom,scrollY:$('#workspace').scrollTop/canvas.zoom
 };
 clearArrangementUndo();
 delete canvas.bulkLayout;delete canvas.bulkAfter;for(const note of notes)delete note.collapseLayout;applyNoteLayout(placed);$('#workspace').scrollTo(0,0);changed();
 undo.after=new Map(layoutItems().map(n=>[n.id,n]));
 undo.expires=Date.now()+10000;
 undo.timer=setTimeout(clearArrangementUndo,10000);
 arrangementUndo=undo;
 $('#revert-arrangement').hidden=false;
}
function mountGrid(){
  const c=currentCanvas(),width=Math.max(320,$('#workspace').clientWidth-10);
  const across=width<610?1:width>1400?3:Math.min(2,canvasNotes().length||1);
  c.cellWidth=20;c.snapVersion=2;c.worldColumns=Math.max(Math.ceil(width/20)+8,Math.min(4096,Number(c.worldColumns)||80));c.worldRows=Math.max(8,Number(c.worldRows)||8);
  const height=Math.max(9,Math.floor(($('#workspace').clientHeight-12)/20/Math.ceil(Math.max(1,canvasNotes().length)/across)));
  const units=Math.max(8,Math.floor(width/20)),span=Math.max(8,Math.floor(units/across));
  $$('.grid-stack-item').forEach((el,index)=>{const n=state.notes.find(n=>n.id===el.getAttribute('gs-id'));if(!n)return;let pos;
    if(n.grid&&c.manualGrid){pos={x:Math.max(0,n.grid.x),y:n.grid.y,w:Math.max(8,n.grid.w),h:Math.max(4,n.grid.h)};}
    else pos={x:index%across*span,y:Math.floor(index/across)*height,w:Math.max(8,span-1),h:height-1};
    if(n.collapsed)pos.h=2;for(const key of ['x','y','w','h'])el.setAttribute('gs-'+key,pos[key]);el.setAttribute('gs-min-w',8);el.setAttribute('gs-min-h',n.collapsed?2:4);el.setAttribute('gs-no-resize',n.collapsed?'true':'false');el.setAttribute('gs-locked',n.positionLocked?'true':'false');el.setAttribute('gs-no-move',n.positionLocked?'true':'false');
  });
  $('#note-grid').style.width=c.worldColumns*c.cellWidth+'px';
  grid=GridStack.init({column:c.worldColumns,cellHeight:20,margin:0,minRow:0,float:true,animate:true,handle:'.note-heading',draggable:{handle:'.note-heading',cancel:'input,button,a',scroll:true},resizable:{handles:'n,ne,e,se,s,sw,w,nw'},alwaysShowResizeHandle:false},$('#note-grid'));
  c.worldVersion=1;c.manualGrid=true;
  grid.on('dragstart',()=>{gridInteracting=true;});grid.on('resizestart',(_event,el)=>{gridInteracting=true;if(resizeIntent)resizeIntent.layout=layoutItems();});grid.on('resizestop',(_event,el)=>{gridInteracting=false;requestAnimationFrame(()=>applyCanvasSurface());const intent=resizeIntent;resizeIntent=null;if(!intent?.layout)return;const original=intent.layout.find(n=>n.id===el.gridstackNode.id);if(!original)return;const ws=$('#workspace'),dx=Math.round((intent.lastX-intent.x+(ws.scrollLeft-(intent.scrollLeft||0)))/(20*currentCanvas().zoom)),dy=Math.round((intent.lastY-intent.y+(ws.scrollTop-(intent.scrollTop||0)))/(20*currentCanvas().zoom)),d=intent.direction;const wanted={x:original.x+(d.includes('w')?dx:0),y:original.y+(d.includes('n')?dy:0),w:Math.max(8,original.w+(d.includes('e')?dx:d.includes('w')?-dx:0)),h:Math.max(4,original.h+(d.includes('s')?dy:d.includes('n')?-dy:0))};applyNoteLayout(resizeLayout(intent.layout,original.id,wanted,d));});grid.on('drag resize',()=>applyCanvasSurface());grid.on('dragstop',()=>{gridInteracting=false;requestAnimationFrame(()=>applyCanvasSurface());const intent=noteDragIntent;noteDragIntent=null;const el=$('#workspace'),node=intent&&grid.engine.nodes.find(n=>n.id===intent.id);if(intent&&node&&intent.lastX<intent.x-20&&intent.lastX<el.getBoundingClientRect().left+60&&el.scrollLeft<5){const shift=node.w+2,rows=intent.layout.map(n=>n.id===node.id?{...n,x:0,y:node.y}:{...n,x:n.x+shift});currentCanvas().originX=(currentCanvas().originX||0)-shift;for(const key of ['bulkLayout','bulkAfter'])for(const pos of currentCanvas()[key]||[])pos.x+=shift;for(const note of canvasNotes())for(const key of ['before','after'])for(const pos of note.collapseLayout?.[key]||[])pos.x+=shift;applyNoteLayout(rows);el.scrollLeft=0;}else captureGrid();growCanvas();});grid.on('change',()=>{if(gridReady)captureGrid();});gridReady=true;captureGrid();applyCanvasSurface();
  if(detachedId)document.body.classList.add('detached-note');
}
function captureGrid(){if(!grid||!gridReady)return;
 if(arrangementUndo&&(arrangementUndo.canvas!==currentCanvas()||!sameArrangement(layoutItems(),arrangementUndo.after)))clearArrangementUndo();
 for(const node of grid.engine.nodes){const n=state.notes.find(n=>n.id===node.id);if(n)n.grid={x:node.x,y:node.y,w:node.w,h:node.h};}currentCanvas().gridColumns=grid.getColumn();changed();applyCanvasSurface();}
function growCanvas(){applyCanvasSurface();}
function applyCanvasSurface(){
 if(!grid)return;const c=currentCanvas(),z=c.zoom||1,el=$('#workspace');$('main').style.setProperty('--canvas-scrollbar',Math.max(0,el.offsetWidth-el.clientWidth)+'px');
 const right=Math.max(1,...grid.engine.nodes.map(n=>n.x+n.w)),bottom=Math.max(1,...grid.engine.nodes.map(n=>n.y+n.h));
 if(right+5>c.worldColumns&&c.worldColumns<4096){c.worldColumns=Math.min(4096,right+24);const ready=gridReady;gridReady=false;grid.column(c.worldColumns,'none');gridReady=ready;}
 const viewportWidth=Math.max(320,(el.clientWidth-12)/z),viewportHeight=Math.max(200,(el.clientHeight-12)/z);
 let worldWidth=Math.max(viewportWidth,(right+2)*c.cellWidth),worldHeight=Math.max(viewportHeight,(bottom+2)*20);
 // While a note is being moved or resized the canvas may grow but never shrinks, so the
 // view does not jump; it settles to the new size once the pointer is released.
 // Never shrink the canvas under the current view: that would yank the scroll position.
 worldWidth=Math.max(worldWidth,(el.scrollLeft+el.clientWidth)/z);worldHeight=Math.max(worldHeight,(el.scrollTop+el.clientHeight)/z);
 if(gridInteracting){const surface=$('#canvas-surface');worldWidth=Math.max(worldWidth,(parseFloat(surface.style.width)||0)/z);worldHeight=Math.max(worldHeight,(parseFloat(surface.style.height)||0)/z);}
 c.worldRows=Math.ceil(worldHeight/20);
 const dotStep=20*z*(z<.35?4:z<.7?2:1),surface=$('#canvas-surface');surface.style.backgroundSize=dotStep+'px '+dotStep+'px';surface.style.setProperty('--dot-r',Math.max(.6,Math.min(1.3,.85*Math.sqrt(z)*(z<.7?1.25:1))).toFixed(2)+'px');$('#canvas-surface').style.width=worldWidth*z+'px';$('#canvas-surface').style.height=worldHeight*z+'px';
 $('#note-grid').style.width=c.worldColumns*c.cellWidth+'px';$('#note-grid').style.height=worldHeight+'px';
 $('#note-grid').style.transform=`scale(${z})`;$('#canvas-zoom-value').textContent=Math.round(z*100)+'%';
}
let gridInteracting=false;
let wheelZoomFrame=0,wheelZoomTarget=null,wheelZoomPointer=null,wheelZoomCanvas=null;
document.addEventListener('wheel',event=>{if(!event.ctrlKey)return;event.preventDefault();if(!event.target.closest('#workspace')||focusedNoteId||detachedId||!event.deltaY)return;if(Date.now()-fitSnapAt<450){wheelZoomTarget=null;return;}if(wheelZoomTarget!==null&&wheelZoomCanvas!==state.activeCanvas)wheelZoomTarget=null;wheelZoomCanvas=state.activeCanvas;const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?$('#workspace').clientHeight:1),old=wheelZoomTarget??currentCanvas().zoom;wheelZoomTarget=Math.max(.25,Math.min(2,Math.abs(pixels)<50?old*Math.exp(-pixels*.012):old-Math.sign(pixels)*.1));wheelZoomPointer={x:event.clientX,y:event.clientY};if(!wheelZoomFrame)wheelZoomFrame=requestAnimationFrame(()=>{wheelZoomFrame=0;const target=wheelZoomTarget,pointer=wheelZoomPointer;wheelZoomTarget=null;if(wheelZoomCanvas===state.activeCanvas)zoomCanvas(target-currentCanvas().zoom,false,pointer);});},{passive:false,capture:true});
function rememberCanvasView(){if(!state?.canvases||focusedNoteId||detachedId)return;const c=currentCanvas(),el=$('#workspace');if(el){c.scrollX=el.scrollLeft/c.zoom;c.scrollY=el.scrollTop/c.zoom;}}
let fitSnapAt=0;
function notesBounds(){if(!grid?.engine.nodes.length)return null;const nodes=grid.engine.nodes,x=Math.min(...nodes.map(n=>n.x)),y=Math.min(...nodes.map(n=>n.y)),r=Math.max(...nodes.map(n=>n.x+n.w)),b=Math.max(...nodes.map(n=>n.y+n.h));return {x:x*20,y:y*20,w:(r-x)*20,h:(b-y)*20};}
function fitZoom(){const box=notesBounds(),el=$('#workspace');if(!box||!el)return null;return Math.max(.25,Math.min(2,Math.floor(Math.min((el.clientWidth-30)/box.w,(el.clientHeight-30)/box.h)*1000)/1000));}
function centerOnNotes(z){const box=notesBounds(),el=$('#workspace');if(!box)return;el.scrollLeft=Math.max(0,(box.x+box.w/2)*z-el.clientWidth/2);el.scrollTop=Math.max(0,(box.y+box.h/2)*z-el.clientHeight/2);}
function zoomCanvas(delta,reset=false,pointer=null){if(focusedNoteId||detachedId)return;const c=currentCanvas(),el=$('#workspace'),old=c.zoom||1;let next=reset?1:Math.max(.25,Math.min(2,Math.round((old+delta)*1000)/1000)),snapped=false;
 // Passing the level where all notes fit stops there once; the next step continues past it.
 const fit=reset?null:fitZoom();if(fit&&Math.abs(old-fit)>=.03&&Math.abs(next-fit)>=.03&&(old-fit)*(next-fit)<0){next=fit;snapped=true;}const rect=el.getBoundingClientRect(),anchorX=pointer?pointer.x-rect.left:el.clientWidth/2,anchorY=pointer?pointer.y-rect.top:el.clientHeight/2;const centerX=(el.scrollLeft+anchorX)/old,centerY=(el.scrollTop+anchorY)/old;c.zoom=next;applyCanvasSurface();if(snapped){centerOnNotes(next);fitSnapAt=Date.now();$('#canvas-zoom-value').classList.add('zoom-fit');clearTimeout(window.zoomFitTimer);window.zoomFitTimer=setTimeout(()=>$('#canvas-zoom-value').classList.remove('zoom-fit'),900);}else{el.scrollLeft=Math.max(0,centerX*next-anchorX);el.scrollTop=Math.max(0,centerY*next-anchorY);}rememberCanvasView();changed();}
function updateCanvasTitle(){if(detachedId)updateDetachedChrome();$('#canvas-name').textContent=currentCanvas().name;$('#canvas-selector').title='Select canvas · '+currentCanvas().name;}
function switchCanvas(id){if(detachedId||id===state.activeCanvas)return;if(!state.canvases.some(c=>c.id===id))return;rememberCanvasView();if(focusedNoteId)exitNoteFullscreen();state.activeCanvas=id;const notes=canvasNotes();if(!notes.length){const n=makeNote();n.canvasId=id;state.notes.push(n);dirtyNotes.add(n.id);}state.active=canvasNotes()[0].id;renderWorkspace();const c=currentCanvas();requestAnimationFrame(()=>$('#workspace').scrollTo(c.scrollX*c.zoom,c.scrollY*c.zoom));changed();}
function openCanvasMenu(anchor){popup(anchor,`<div class="popup-label">CANVASES</div>${state.canvases.map(c=>'<div class="canvas-menu-row">'+menuItem(c.id===state.activeCanvas?'Check':'PanelsTopLeft',esc(c.name),'canvas-switch','data-id="'+c.id+'"')+btn('Pencil','Rename canvas '+c.name,'canvas-rename','data-id="'+c.id+'"')+'</div>').join('')}<hr>${menuItem('Plus','New canvas…','canvas-new')}`);}
function canvasNameDialog(rename,canvasId=null){if(!rename&&state.canvases.length>=100)return toast('You can have up to 100 canvases.');closePopup();const current=state.canvases.find(c=>c.id===canvasId)||currentCanvas();openModal(rename?'Rename canvas':'New canvas',`<label>Canvas name<input name="name" maxlength="50" value="${esc(rename?current.name:'Canvas '+(state.canvases.length+1))}" required autofocus></label>`,data=>{const name=data.get('name').trim();if(!name)return false;if(rename){current.name=name;updateCanvasTitle();changed();}else{const c={id:uid(),name,zoom:1,manualGrid:false};state.canvases.push(c);switchCanvas(c.id);} });}
function applyRemoteNote(incoming,ack=false){const note=state.notes.find(n=>n.id===incoming.id)||state.trash.find(n=>n.id===incoming.id);if(!note||(!ack&&dirtyNotes.has(note.id)))return;const docChanged=JSON.stringify(note.doc)!==JSON.stringify(incoming.doc);const quickChanged=inQuickAccess(note)!==inQuickAccess(incoming);Object.assign(note,{doc:incoming.doc,title:incoming.title,color:incoming.color,updated:incoming.updated,hyperlinksEnabled:incoming.hyperlinksEnabled!==false,filePath:incoming.filePath||note.filePath});if(inQuickAccess(incoming))note.quickAccess=incoming.quickAccess;else delete note.quickAccess;if(quickChanged)refreshQuickAccessButtons(note.id);const editor=editors.get(note.id);if(docChanged&&editor)editor.commands.setContent(note.doc,{emitUpdate:false});const card=cards.get(note.id);if(card){$('.note-label',card).textContent=note.title;const input=$('.note-title',card);if(input.hidden)input.value=note.title;card.style.setProperty('--note-color',note.color);card.style.setProperty('--note-heading-ink',foreground(note.color));}refreshNoteLinks(note.id);updateMediaOnly(note.id);if(note.id===state.active)updateActive();}
function enterNoteFullscreen(id) {
  if(!state.notes.some(n=>n.id===id))return;
  state.active=id;if(activeNote().collapsed)toggleNoteCollapse(id);focusedNoteId=id;updateActive();
  document.body.classList.add('note-fullscreen');
  $$('.grid-stack-item').forEach(el=>el.classList.toggle('fullscreen-note',el.getAttribute('gs-id')===id));
  $('#exit-note-fullscreen').hidden=false;grid?.enableMove(false);grid?.enableResize(false);
  updateHeaderButtons();bridge?.fullscreen(true);editors.get(id)?.commands.focus();
}
function exitNoteFullscreen() {
  focusedNoteId=null;document.body.classList.remove('note-fullscreen');
  $$('.fullscreen-note').forEach(el=>el.classList.remove('fullscreen-note'));
  $('#exit-note-fullscreen').hidden=true;grid?.enableMove(true);grid?.enableResize(true);
  updateHeaderButtons();bridge?.fullscreen(false);activeEditor()?.commands.focus();
}
let resizeFrame;
new ResizeObserver(()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{if(grid&&gridReady)applyCanvasSurface();});}).observe($('#workspace'));
$('#workspace').addEventListener('scroll',()=>{rememberCanvasView();clearTimeout(window.canvasScrollTimer);window.canvasScrollTimer=setTimeout(changed,350);},{passive:true});
let pan=null,spaceHeld=false;
document.addEventListener('keyup',event=>{if(event.code==='Space')spaceHeld=false;});
document.addEventListener('keydown',event=>{if(event.code==='Space'&&!event.target.closest('input,textarea,select,.tiptap,dialog')){spaceHeld=true;event.preventDefault();}});
$('#workspace').addEventListener('pointerdown',event=>{if(focusedNoteId||detachedId||![0,1].includes(event.button)||event.target.closest('.grid-stack-item'))return;event.preventDefault();const el=$('#workspace'),rect=el.getBoundingClientRect();el.focus({preventScroll:true});if(event.clientX-rect.left>=el.clientWidth||event.clientY-rect.top>=el.clientHeight)return;pan={x:event.clientX,y:event.clientY,left:el.scrollLeft,top:el.scrollTop};el.setPointerCapture(event.pointerId);el.classList.add('canvas-panning');});
$('#workspace').addEventListener('pointermove',event=>{if(!pan)return;$('#workspace').scrollLeft=pan.left-(event.clientX-pan.x);$('#workspace').scrollTop=pan.top-(event.clientY-pan.y);});
function endCanvasPan(event){if(!pan)return;pan=null;const el=$('#workspace');if(event?.pointerId!==undefined&&el.hasPointerCapture(event.pointerId))el.releasePointerCapture(event.pointerId);el.classList.remove('canvas-panning');rememberCanvasView();changed();}
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('#workspace').addEventListener(type,endCanvasPan);
window.addEventListener('blur',()=>{spaceHeld=false;endCanvasPan();});
function addNote(note = makeNote('Untitled note', palette[state.notes.length % palette.length])) { if(focusedNoteId)exitNoteFullscreen();note.canvasId=state.activeCanvas;if(!note.grid&&currentCanvas().manualGrid){const c=currentCanvas(),el=$('#workspace');note.grid={x:Math.max(0,Math.floor(el.scrollLeft/c.zoom/c.cellWidth)+1),y:Math.max(0,Math.floor(el.scrollTop/c.zoom/20)+1),w:Math.max(8,Math.floor(Math.min(480,el.clientWidth/c.zoom*.5)/20)),h:Math.max(8,Math.floor(el.clientHeight/c.zoom/20*.65))};}dirtyNotes.add(note.id);state.notes.push(note); state.visible.push(note.id); state.active = note.id;  renderWorkspace(); changed();requestAnimationFrame(()=>{const el=$(`[gs-id="${note.id}"]`);el?.scrollIntoView({block:'center',inline:'center',behavior:'smooth'});editors.get(note.id)?.commands.focus(null,{scrollIntoView:false});}); }
function closeNote(id) {
  if(focusedNoteId===id)exitNoteFullscreen();
  const index = state.notes.findIndex(n => n.id === id); if (index < 0) return; const [note] = state.notes.splice(index, 1); state.trash.unshift(note); state.visible = state.visible.filter(x => x !== id);
  if (!canvasNotes().length) { const n = makeNote();n.canvasId=state.activeCanvas;dirtyNotes.add(n.id);state.notes.push(n); state.visible = [n.id]; }
  if (state.active === id) state.active = canvasNotes()[0].id;
  if (!state.visible.length) state.visible = [state.active];  renderWorkspace(); changed(); toast('Note closed. Restore it from Closed notes.');
}
function dayLabel(key) { return key === dateKey() ? 'Today' : key === dateKey(-1) ? 'Yesterday' : key === dateKey(1) ? 'Tomorrow' : new Date(key + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }); }
function isDayCollapsed(key){return key!==dateKey() && state.settings.dayCollapsed[key]!==false;}
function dayHtml(key) {
  const tasks = state.tasks.filter(t => t.date === key); const done = tasks.filter(t => t.done).length;
  const collapsed=isDayCollapsed(key),today=key===dateKey();
  return `<section class="day ${today?'is-today':''} ${collapsed?'day-collapsed':''}" data-date="${key}"><button class="day-heading" data-action="day-toggle" data-date="${key}" aria-expanded="${!collapsed}" aria-label="${today?'Today tasks':(collapsed?'Expand ':'Collapse ')+dayLabel(key)+' tasks'}"><span class="day-name">${dayLabel(key)}<span>${new Date(key+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></span><span class="day-count" aria-label="${done} of ${tasks.length} completed">${done}/${tasks.length}</span>${icon(today?'CheckSquare':collapsed?'ChevronRight':'ChevronDown',13)}</button><div class="day-body" ${collapsed?'hidden':''}><div class="task-list">${tasks.map(t=>`<div class="task ${t.done?'done':''}" draggable="true" data-task-id="${t.id}"><span class="task-grip" title="Drag to move">${icon('GripVertical',13)}</span><input type="checkbox" aria-label="Mark ${esc(t.text)} complete" data-task-check="${t.id}" ${t.done?'checked':''}><button class="task-text" data-action="edit-task" data-id="${t.id}" title="Edit task">${esc(t.text)}</button>${btn('MoreHorizontal','Move or edit task','task-options',`data-id="${t.id}" class="task-menu"`)}</div>`).join('')}</div><form class="task-entry" data-date="${key}"><span>${icon('Plus',15)}</span><input aria-label="Add task for ${key}" placeholder="Add a task…" maxlength="500" autocomplete="off"><button type="submit" aria-label="Add task">${icon('ArrowRight',15)}</button></form></div></section>`;
}
function renderPlanner() {
  const list = []; for (let i = -daysBefore; i <= daysAfter; i++) list.push(dateKey(i,new Date(plannerAnchor+'T12:00:00')));
  $('#days').innerHTML = list.map(dayHtml).join(''); updateProgress();
}
function updateProgress() { const tasks = state.tasks.filter(t => t.date === dateKey()); $('#today-progress').textContent = tasks.length ? `${tasks.filter(t => t.done).length} of ${tasks.length} done today` : 'A fresh start for today'; }
function refreshDays(...keys) { [...new Set(keys)].forEach(key => { const el = $(`.day[data-date="${key}"]`); if (el) el.outerHTML = dayHtml(key); }); updateProgress(); changed(); }
function openModal(title, content, onSubmit, submitLabel = 'Save') {
  closePopup(); const modal = $('#modal');
  modal.innerHTML = `<form method="dialog"><header><h2>${esc(title)}</h2>${btn('X','Close dialog','modal-close')}</header><div class="modal-body">${content}</div><footer><button type="button" data-action="modal-close">Cancel</button>${onSubmit ? `<button type="submit" class="primary">${esc(submitLabel)}</button>` : ''}</footer></form>`;
  $('form',modal).onsubmit = async event => {event.preventDefault();const button=event.target.querySelector('[type=submit]');if(button?.disabled)return;if(button)button.disabled=true;try{if(onSubmit){const result=await onSubmit(new FormData(event.target));if(result!==false)modal.close();}else modal.close();}catch(error){toast(error.message||'The action could not be completed.');}finally{if(button)button.disabled=false;}};
  modal.showModal();
}
function closePopup() { $('#popup').hidden = true; $('#popup').innerHTML = ''; }
function popup(anchor, html) {
  const rect = anchor.getBoundingClientRect(); const el = $('#popup'); el.innerHTML = html; el.hidden = false;
  el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, rect.right - el.offsetWidth)) + 'px';
  el.style.top = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, rect.bottom + 6)) + 'px';
}
function menuItem(symbol,label,action,extra=''){return `<button class="popup-item" data-action="${action}" ${extra}>${icon(symbol,15)}<span>${label}</span></button>`;}
function openFileMenu(anchor){if(detachedId){popup(anchor,`<div class="popup-label">FILE</div>${menuItem('HardDrive','Save note','save')}${menuItem('Download','Export active note…','export')}${menuItem('Printer','Print active note…','print')}${menuItem('PictureInPicture2','Return to canvas','detach-note',`data-id="${detachedId}"`)}${menuItem('X','Close window','window-close')}`);return;}popup(anchor,`<div class="popup-label">FILE</div>${menuItem('Plus','New note','new')}${menuItem('Workflow','New flowchart note','new-flowchart')}${menuItem('FolderOpen','Open notes…','open')}${menuItem('HardDrive','Save all','save')}<hr>${menuItem('Download','Export active note…','export')}${menuItem('Printer','Print active note…','print')}<hr>${menuItem('ArchiveRestore','Closed notes','trash')}${menuItem('FolderOpen','Open notes folder','notes-folder')}<details class="menu-sublist"><summary>${icon('ArchiveRestore',15)} Canvas backups ${icon('ChevronDown',12)}</summary>${menuItem('Download','Export this canvas (notes only)…','backup-canvas')}${menuItem('Download','Export all canvases and planner…','backup')}${menuItem('ArchiveRestore','Import canvases and planner backup…','restore')}</details><hr>${menuItem('PanelRightClose','Hide to system tray','hide-to-tray')}${menuItem('X','Quit Mosaic Notes','quit-app')}`);}
function noteMenu(id){return `<div class="popup-label">NOTE</div>${menuItem('Palette','Background color','color',`data-id="${id}"`)}${menuItem('Link',noteLinksEnabled(state.notes.find(n=>n.id===id))?'Disable hyperlinks':'Enable hyperlinks','toggle-hyperlinks',`data-id="${id}"`)}${menuItem('Copy','Copy note','copy-note',`data-id="${id}"`)}${menuItem('FileText','Rename','rename-note',`data-id="${id}"`)}${state.settings.quickAccess===false?'':menuItem('Star',inQuickAccess(state.notes.find(n=>n.id===id))?'Remove from Quick Access':'Add to Quick Access','quick-access-note',`data-id="${id}"`)}${detachedId?'':menuItem('Minimize','Fit note to content','fit-note',`data-id="${id}"`)}<hr>${menuItem('FolderOpen','Show file in folder','note-location',`data-id="${id}"`)}${menuItem('Copy','Copy path','copy-path',`data-id="${id}"`)}<hr>${menuItem('Trash2','Delete note…','delete-note',`data-id="${id}" class="danger"`)}<hr>${menuItem('PictureInPicture2',detachedId?'Return to canvas':'Detach note','detach-note',`data-id="${id}"`)}${menuItem('X',detachedId?'Close window':'Close note','close-note',`data-id="${id}"`)}`;}
function toolbarVisible(action){const el=$(`.toolbar [data-action="${action}"]`);return !!el&&el.getClientRects().length>0;}
function formatMenu(){const choices=[['AArrowDown','Decrease font size','font-smaller'],['AArrowUp','Increase font size','font-larger'],['Bold','Bold (Ctrl+B)','bold'],['Italic','Italic (Ctrl+I)','italic'],['Underline','Underline (Ctrl+U)','underline'],['Strikethrough','Strikethrough','strike'],['List','Lists and numbering','lists-menu'],['Link','Insert or edit link','link'],['Table','Table options','table'],['RemoveFormatting','Clear formatting','clear']];let menu=choices.filter(([, ,action])=>!toolbarVisible(action)).map(([symbol,label,action])=>menuItem(symbol,label,action)).join('');if(!$('#font-family').getClientRects().length)menu+=`<details class="menu-sublist"><summary>${icon('FileText',15)} Font family ${icon('ChevronDown',12)}</summary>${['Segoe UI','Georgia','Consolas','Arial'].map(font=>menuItem('FileText',font,'font-family-preset',`data-font="${font}"`)).join('')}</details>`;if(!$('#font-size').getClientRects().length)menu+=menuItem('FileText','Font size…','font-size-menu');for(const [symbol,label,action] of [['Undo2','Undo','undo'],['Redo2','Redo','redo'],['Search','Find and replace','find']])if(!toolbarVisible(action))menu+=menuItem(symbol,label,action);if(!$('#heading').getClientRects().length)menu+=`<details class="menu-sublist"><summary>${icon('FileText',15)} Text style ${icon('ChevronDown',12)}</summary>${menuItem('FileText','Normal text','style-paragraph')}${[1,2,3].map(level=>menuItem('FileText','Heading '+level,'style-heading',`data-level="${level}"`)).join('')}</details>`;if((detachedId||focusedNoteId)&&!toolbarVisible('flowchart'))menu+=menuItem('Workflow','Draw a flowchart','flowchart');return `<div class="popup-label">MORE TOOLS</div>${menu||'<div class="quiet">All formatting tools are visible.</div>'}`;}
function openFontSizes(anchor){const current=parseFloat(activeEditor().getAttributes('textStyle').fontSize)||state.settings.fontSize;popup(anchor,`<div class="popup-label">FONT SIZE</div><div class="font-size-presets">${[8,9,10,11,12,14,16,18,20,24,28,32,36,48,64,72,96].map(size=>`<button data-action="font-size-preset" data-size="${size}" class="${size===current?'pressed':''}" aria-label="${size} pixels">${size}</button>`).join('')}</div><div class="size-help">Or type a size from 8 to 96.</div>`);}
function updateDetachedChrome(){const note=activeNote();if(!note||!detachedId)return;const ink=foreground(note.color),light=ink==='#383337';const root=document.documentElement;root.style.setProperty('--detached-visual-scale',String(detachedVisualScale));for(const [key,value] of Object.entries({'--detached-color':note.color,'--detached-ink':ink,'--surface':note.color,'--chrome':note.color,'--workspace-bg':note.color,'--ink':ink,'--muted':`color-mix(in srgb, ${ink} 65%, ${note.color})`,'--line':`color-mix(in srgb, ${ink} 18%, ${note.color})`,'--accent':light?'#645078':'#e7d9ff','--accent-tint':`color-mix(in srgb, ${ink} 10%, ${note.color})`}))root.style.setProperty(key,value);const caption=$('.detached-caption');const input=$('.note-title',caption);if(input.hidden){$('.detached-label',caption).textContent=note.title||'Untitled note';input.value=note.title;}const key=note.color+'|'+note.title;if(key!==detachedChromeKey){detachedChromeKey=key;bridge?.windowChrome({color:note.color,symbolColor:ink,title:note.title});}}
function openListsMenu(anchor){const editor=activeEditor();popup(anchor,`<div class="popup-label">BULLETS</div>${[['disc','Solid bullets'],['circle','Hollow bullets'],['square','Square bullets']].map(([style,label])=>menuItem('List',label,'list-style',`data-type="bulletList" data-style="${style}"`)).join('')}<hr><div class="popup-label">NUMBERING</div>${[['decimal','1, 2, 3'],['lower-alpha','a, b, c'],['upper-alpha','A, B, C'],['lower-roman','i, ii, iii'],['upper-roman','I, II, III'],['hierarchical','1 · 1.1 · 1.1.1']].map(([style,label])=>menuItem('ListOrdered',label,'list-style',`data-type="orderedList" data-style="${style}"`)).join('')}<label class="list-start">Start at <input id="list-start" type="number" min="1" max="999" aria-label="Numbering starts at" value="${editor.getAttributes('orderedList').start||1}"></label><hr>${menuItem('IndentIncrease','Indent list item','list-indent',editor.can().sinkListItem('listItem')?'':'disabled')}${menuItem('IndentDecrease','Outdent list item','list-outdent',editor.can().liftListItem('listItem')?'':'disabled')}`);}
function applyFontSize(value,restoreFocus=true){const size=Math.round(Number(value));if(!Number.isFinite(size)||size<8||size>96){toast('Choose a font size from 8 to 96.');updateActive();return;}const chain=activeEditor().chain();if(restoreFocus)chain.focus();chain.setFontSize(size+'px').run();$('#font-size').value=size;updateActive();}
function changeFontSize(delta){closePopup();const current=parseFloat(activeEditor().getAttributes('textStyle').fontSize)||state.settings.fontSize;applyFontSize(Math.max(8,Math.min(96,current+delta)));}
async function writeClipboard(data){if(bridge?.copyNote)await bridge.copyNote(data);else{const values={'text/plain':new Blob([data.text],{type:'text/plain'}),'text/html':new Blob([data.html],{type:'text/html'})};if(data.image){const bytes=Uint8Array.from(atob(data.image.split(',')[1]),c=>c.charCodeAt(0));values['image/png']=new Blob([bytes],{type:'image/png'});}await navigator.clipboard.write([new ClipboardItem(values)]);}}
async function copySelection(cut){const editor=activeEditor(),{from,to,empty}=editor.state.selection,originalDoc=editor.state.doc;closePopup();if(empty)return toast('Select some text or an image first.');const div=document.createElement('div');div.appendChild(DOMSerializer.fromSchema(editor.schema).serializeFragment(editor.state.selection.content().content));const selectedNode=editor.state.selection.node;await writeClipboard({text:editor.state.doc.textBetween(from,to,'\n'),html:div.innerHTML,image:selectedNode?.type.name==='image'?selectedNode.attrs.src:selectedNode?.type.name==='flowchart'?selectedNode.attrs.preview:undefined});if(cut){if(editor.isDestroyed||!editor.state.doc.eq(originalDoc))return toast('Selection copied. The note changed before it could be cut.');editor.chain().focus().deleteRange({from,to}).run();}toast(cut?'Selection cut.':'Selection copied.');}
async function readClipboard(){if(bridge?.readClipboard)return bridge.readClipboard();const result={text:'',html:'',image:''};for(const item of await navigator.clipboard.read()){if(item.types.includes('text/html'))result.html=await(await item.getType('text/html')).text();if(item.types.includes('text/plain'))result.text=await(await item.getType('text/plain')).text();const imageType=item.types.find(type=>/^image\/(png|jpeg|gif|webp)$/.test(type));if(imageType)result.image=await fileDataUrl(await item.getType(imageType));}return result;}
function hasRichMediaHtml(html){return /data-type=["']flowchart["']|<img[^>]+src=["']data:image\/(png|jpeg|gif|webp);base64,/i.test(html);}
async function pasteSelection(){closePopup();const editor=activeEditor(),selection={from:editor.state.selection.from,to:editor.state.selection.to};const data=await readClipboard();editor.commands.setTextSelection(selection);if(hasRichMediaHtml(data.html))editor.chain().focus().insertContent(pasteHtmlForNote(data.html,activeNote())).run();else if(data.html)editor.chain().focus().insertContent(pasteHtmlForNote(data.html,activeNote())).run();else if(data.text)editor.chain().focus().insertContent(data.text.split(/\r?\n/).map(text=>({type:'paragraph',...(text?{content:[{type:'text',text}]}:{})}))).run();else if(data.image)insertImage(editor,data.image);}
function fileDataUrl(file){return new Promise((resolve,reject)=>{if(file.size>10*1024*1024)return reject(new Error('Use an image smaller than 10 MB.'));const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read this image.'));reader.readAsDataURL(file);});}
function imageDisplayWidth(editor,src){return new Promise(resolve=>{const probe=new Image();probe.onload=()=>{const root=editor.view.dom,style=getComputedStyle(root),available=Math.max(80,root.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0)-4),natural=probe.naturalWidth/(window.devicePixelRatio||1);resolve(Math.round(Math.max(80,Math.min(3000,natural,available))));};probe.onerror=()=>resolve(null);probe.src=src;});}
async function insertImage(editor,src){if(src.length>14*1024*1024)return toast('Use an image smaller than 10 MB.');if(!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src))return toast('Use a PNG, JPEG, GIF, or WebP image.');const selection=editor.state.selection,displayWidth=await imageDisplayWidth(editor,src);if(editor.isDestroyed)return;const chain=editor.chain().focus();if(editor.state.doc.content.size>=selection.to)chain.setTextSelection({from:selection.from,to:selection.to});chain.setImage({src,alt:'Pasted image',...(displayWidth?{displayWidth}:{})}).run();}
document.addEventListener('contextmenu',event=>{
  const header=event.target.closest('.note-heading'),body=event.target.closest('.tiptap');if(!header&&!body){if(event.target.closest('#workspace')&&!event.target.closest('.note-card')){event.preventDefault();popup({getBoundingClientRect:()=>({right:event.clientX,bottom:event.clientY})},menuItem('ClipboardPaste','Paste as new note','paste-canvas'));}return;}
  event.preventDefault();const card=(header||body).closest('[data-card-id]');state.active=card?.dataset.cardId||detachedId;updateActive();
  const anchor={getBoundingClientRect:()=>({right:event.clientX,bottom:event.clientY})};
  if(header){popup(anchor,noteMenu(state.active));return;}
  activeEditor().commands.focus();
  popup(anchor,`<div class="popup-label">EDIT NOTE</div>${menuItem('Undo2','Undo','undo')}${menuItem('Redo2','Redo','redo')}<hr>${menuItem('Scissors','Cut','edit-cut',activeEditor().state.selection.empty?'disabled':'')}${menuItem('Copy','Copy','edit-copy',activeEditor().state.selection.empty?'disabled':'')}${menuItem('ClipboardPaste','Paste','edit-paste')}${menuItem('FileText','Select all','edit-select-all')}<hr><details class="menu-sublist"><summary>${icon('Bold',15)} Formatting ${icon('ChevronDown',12)}</summary>${menuItem('Bold','Bold','bold')}${menuItem('Italic','Italic','italic')}${menuItem('Underline','Underline','underline')}${menuItem('Strikethrough','Strikethrough','strike')}<details class="menu-sublist"><summary>${icon('FileText',15)} Text style ${icon('ChevronDown',12)}</summary>${menuItem('FileText','Normal text','style-paragraph')}${[1,2,3].map(level=>menuItem('FileText','Heading '+level,'style-heading',`data-level="${level}"`)).join('')}${menuItem('List','Lists and numbering','lists-menu')}</details>${menuItem('Link','Insert or edit link','link')}${menuItem('Table','Table options','table')}${menuItem('RemoveFormatting','Clear formatting','clear')}</details>`);
});
function openLink(url) { if (!/^(https?:\/\/|mailto:)/i.test(url)) return toast('Use an https://, http://, or mailto: link.'); bridge ? bridge.openLink(url) : window.open(url, '_blank', 'noopener'); }
function colorPopup(anchor, id) {
  const note = state.notes.find(n => n.id === id);
  popup(anchor, `<div class="popup-label">NOTE BACKGROUND</div><div class="swatches">${palette.map(c => `<button title="${c}" aria-label="Use ${c} background" class="swatch" data-action="note-color" data-id="${id}" data-color="${c}" style="background:${c}">${note.color === c ? icon('Check',16) : ''}</button>`).join('')}</div><label class="custom-color">Custom color <input type="color" aria-label="Custom note background" data-note-color="${id}" value="${note.color}"></label>`);
}
function foreground(color) { const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.32?'#383337':'#fffaf6'; }
function updateNoteColor(id, color) { const n = state.notes.find(n=>n.id===id); if(!n)return; n.color = color;dirtyNotes.add(id); $(`[data-card-id="${id}"]`)?.style.setProperty('--note-color', color); $(`[data-card-id="${id}"]`)?.style.setProperty('--note-heading-ink', foreground(color)); if(detachedId)updateDetachedChrome(); changed(); }
function settings() {
  const s = state.settings;
  openModal('Settings', `<div class="settings-section"><h3>Appearance</h3><div class="settings-grid"><label>Theme<select name="theme"><option value="light" ${s.theme === 'light'?'selected':''}>Light</option><option value="dark" ${s.theme === 'dark'?'selected':''}>Dark</option></select></label><label>Workspace background<input type="color" name="background" value="${s.background}"></label><label>Writing font<select name="font">${['Segoe UI','Georgia','Consolas','Arial'].map(f=>`<option ${s.font === f?'selected':''}>${f}</option>`).join('')}</select></label><label>Text size<select name="fontSize">${[12,14,16,18,20,24,28].map(n=>`<option value="${n}" ${n===s.fontSize?'selected':''}>${n} px</option>`).join('')}</select></label></div><div class="settings-swatches">${palette.map(color=>`<button type="button" class="swatch" data-action="workspace-color" data-color="${color}" title="Workspace ${color}" aria-label="Workspace ${color}" style="background:${color}"></button>`).join('')}</div></div><div class="settings-section"><h3>Quick Access and startup</h3><label class="checkbox-label"><input type="checkbox" name="quickAccess" ${s.quickAccess!==false?'checked':''}> Quick Access: edge tab and note stars</label><p class="quiet">Turn off to remove the edge tab and the stars completely.</p>${loaded.appInfo?.store?`<p class="quiet">Start with Windows is managed by Windows for the Store version. <button type="button" data-action="startup-settings">Open startup settings</button></p>`:`<label class="checkbox-label"><input type="checkbox" name="startWithWindows" ${s.startWithWindows===true?'checked':''}> Start with Windows (silently, in the system tray)</label>`}</div><div class="settings-section"><h3>Canvases</h3><div class="settings-actions"><button type="button" data-action="arrange">${icon('Grid2X2')} Arrange evenly</button><button type="button" data-action="collapse-all">${icon('FoldVertical')} Collapse all notes</button><button type="button" data-action="expand-all">${icon('UnfoldVertical')} Expand all notes</button><button type="button" data-action="help">${icon('CircleHelp')} Quick guide</button></div></div><div class="settings-section"><h3>All canvases and planner backup</h3><p>New notes and imported files are stored as individual .mosaic files in the Notes folder. A workspace backup includes all notes and tasks.</p><div class="backup-buttons"><button type="button" data-action="backup">${icon('Download')} Export all canvases and planner</button><button type="button" data-action="restore">${icon('ArchiveRestore')} Import canvases and planner backup</button></div><div class="storage-path">Notes: ${esc(loaded.notesFolder||'Local Notes folder')}<br>Planner and recovery: ${esc(storagePath)}</div></div><p class="quiet">Mosaic Notes · Offline · No accounts or subscriptions</p>`, data => { Object.assign(state.settings, { theme: data.get('theme'), background: data.get('background'), font: data.get('font'), fontSize: Number(data.get('fontSize')), quickAccess: data.has('quickAccess'), ...(loaded.appInfo?.store?{}:{startWithWindows: data.has('startWithWindows')}) }); applyLayout();updateActive(); changed(); bridge?.appPreferences?.({quickAccess:state.settings.quickAccess,...(loaded.appInfo?.store?{}:{startWithWindows:state.settings.startWithWindows})}).catch(error=>toast(error.message)); });
}
function taskOptions(id) {
  const t = state.tasks.find(t=>t.id===id);
  openModal('Task details', `<label>Task<input name="text" value="${esc(t.text)}" maxlength="500" required></label><label>Day<input type="date" name="date" value="${t.date}" required></label><div class="move-day-buttons"><button type="button" data-move-date="${dateKey(-1)}">Yesterday</button><button type="button" data-move-date="${dateKey()}">Today</button><button type="button" data-move-date="${dateKey(1)}">Tomorrow</button></div><label class="checkbox-label"><input type="checkbox" name="done" ${t.done?'checked':''}> Completed</label><div class="task-dialog-actions"><button type="button" data-action="task-up" data-id="${id}">${icon('ArrowUp')} Move up</button><button type="button" data-action="task-down" data-id="${id}">${icon('ArrowDown')} Move down</button><button type="button" data-action="task-remove" data-id="${id}">${icon('Trash2')} Remove</button></div>`, data => { if(!state.tasks.includes(t))return; const old = t.date; t.text = data.get('text').trim(); if (!t.text) return false; t.date = data.get('date'); t.done = data.has('done'); if(!$(`.day[data-date="${t.date}"]`)){plannerAnchor=t.date;$('#jump-day').value=t.date;renderPlanner();} refreshDays(old,t.date); });
}
function searchResults(){
  const query=$('#find-input').value;if(!query)return [];
  const results=[];
  for(const n of state.notes){if(n.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()))results.push({id:n.id,kind:'label'});const e=editors.get(n.id);if(e)for(const m of matches(e.state.doc,query))results.push({id:n.id,kind:'content',...m});}
  return results;
}
function updateSearch(reset=true){
  const query=$('#find-input').value;
  for(const n of state.notes){const e=editors.get(n.id);if(e&&searchKey.getState(e.state)!==query)e.view.dispatch(e.state.tr.setMeta(searchKey,query));$(`[data-card-id="${n.id}"] .note-label`)?.classList.toggle('label-match',!!query&&n.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));}
  if(reset)findIndex=-1;const results=searchResults();$('#match-count').textContent=`${results.length} ${results.length===1?'match':'matches'}`;return results;
}
function nextMatch(direction){
  const results=updateSearch(false);if(!results.length)return;
  findIndex=(findIndex+direction+results.length)%results.length;const result=results[findIndex];activate(result.id);
  if(result.kind==='content'){if(activeNote().collapsed)toggleNoteCollapse(result.id);const e=editors.get(result.id);e.commands.setTextSelection({from:result.from,to:result.to});e.commands.scrollIntoView();}
  $(`[data-card-id="${result.id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
  $('#match-count').textContent=`${findIndex+1} / ${results.length}${result.kind==='label'?' · label':''}`;
}
function replaceMatches(all){
  if(!replaceTargetId||$('#replace-controls').hidden)return;
  const query=$('#find-input').value;if(!query)return;
  const notes=$('#replace-all-notes').checked?state.notes:state.notes.filter(n=>n.id===replaceTargetId);
  const replacement=$('#replace-input').value;let count=0;
  for(const note of notes){const e=editors.get(note.id);let found=matches(e.state.doc,query);if(!all){const chosen=found.find(m=>m.from>=e.state.selection.from)||found[0];found=chosen?[chosen]:[];}
    if(found.length){let tr=e.state.tr;for(const m of found.reverse())tr=tr.insertText(replacement,m.from,m.to);e.view.dispatch(tr);count+=found.length;}
    if(!all&&count)break;
  }
  updateSearch();toast(`${count} ${count===1?'match':'matches'} replaced in ${$('#replace-all-notes').checked?'note contents':'this note'}.`);
}
async function importNotes() {
  if (!bridge) return $('#browser-import').click();
  const files = await bridge.importNote(); if (files) files.forEach(importOne);
}
function importOne(file) {
  const existing=state.notes.find(n=>n.id===file.id || (file.filePath&&n.filePath?.toLowerCase()===file.filePath.toLowerCase()));
  const temp = new Editor({ extensions: [StarterKit,TextStyleKit,ListStyle,NoteImage.configure({allowBase64:true}),Flowchart,TableKit], content: file.note?.doc || (file.html ? sanitizeHTML(file.text) : { type:'doc', content:file.text.split(/\r?\n/).map(text => ({type:'paragraph', ...(text ? {content:[{type:'text',text}]} : {})})) }) });
  const doc=temp.getJSON();temp.destroy();
  if(bridge?.bindFile&&file.id){const result=bridge.bindFile({id:file.id,doc});if(!result.ok)throw new Error(result.error);}
  if(existing){dirtyNotes.add(existing.id);existing.doc=doc;existing.filePath=file.filePath;if(file.note){existing.title=file.note.title;existing.color=file.note.color;existing.hyperlinksEnabled=file.note.hyperlinksEnabled!==false;}const editor=editors.get(existing.id);editor?.commands.setContent(doc,{emitUpdate:false});refreshNoteLinks(existing.id);activate(existing.id,true);changed();return;}
  const n=makeNote(file.note?.title||file.title,file.note?.color||palette[state.notes.length%palette.length],doc);
  n.hyperlinksEnabled=file.note?.hyperlinksEnabled!==false;if(file.id)n.id=file.id;if(file.filePath)n.filePath=file.filePath;
  const closed=state.trash.findIndex(n=>n.id===file.id);if(closed>=0)state.trash.splice(closed,1);
  addNote(n);
}
async function exportNote(format='html') {
  const editor = activeEditor(), note = activeNote();
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(note.title)}</title><style>${hierarchicalCss}body{font:16px/1.7 'Segoe UI',sans-serif;max-width:850px;margin:48px auto;padding:0 24px;color:#25252a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:8px}pre{white-space:pre-wrap}a{color:#5141a0}</style></head><body><h1>${esc(note.title)}</h1>${editor.getHTML()}</body></html>`;
  if(format==='pdf'){if(bridge){const result=await bridge.print({note:{title:note.title,doc:note.doc},html:sanitizeHTML(editor.getHTML()),mode:'pdf'});if(result?.ok)toast('PDF exported.');else if(result?.error)toast('Could not export PDF: '+result.error);}else openPrintPreview();return;}
  const serialized=JSON.stringify({format:'mosaic-note',version:1,note:{id:note.id,title:note.title,color:note.color,doc:note.doc,updated:note.updated,hyperlinksEnabled:noteLinksEnabled(note)}},null,2);
  if (bridge) { if (await bridge.exportNote({ title:note.title, text:editor.getText(), html,format,serialized })) toast('Note exported.'); }
  else { const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([format==='txt'?editor.getText():format==='mosaic'?serialized:html],{type:format==='txt'?'text/plain':format==='mosaic'?'application/json':'text/html'})); a.download=note.title+'.'+format; a.click(); URL.revokeObjectURL(a.href); }
}
async function handleAction(action, target) {
  if(action.startsWith('activate-note:')){activate(action.slice('activate-note:'.length),true);return;}
  if(diagramIsOpen()&&diagramAction(action))return;
  if(detachedId&&['new','open','canvas-menu','canvas-new','canvas-switch','canvas-rename','arrange','collapse-all','expand-all'].includes(action))return;
  const id = target?.dataset.id; const editor = activeEditor();
  if (['bold','italic','underline','strike','bulletList','orderedList'].includes(action)) { closePopup(); const command = {bold:'toggleBold',italic:'toggleItalic',underline:'toggleUnderline',strike:'toggleStrike',bulletList:'toggleBulletList',orderedList:'toggleOrderedList'}[action]; editor.chain().focus()[command]().run(); return updateActive(); }
  switch(action) {
    case 'workspace-color': $('#modal [name="background"]').value=target.dataset.color;break;
    case 'canvas-menu': openCanvasMenu(target);break;
    case 'canvas-switch': closePopup();switchCanvas(id);break;
    case 'canvas-new': canvasNameDialog(false);break;
    case 'canvas-rename': canvasNameDialog(true,id);break;
    case 'canvas-zoom-in': zoomCanvas(.1);break;
    case 'canvas-zoom-out': zoomCanvas(-.1);break;
    case 'canvas-zoom-reset': zoomCanvas(0,true);break;
    case 'pinned-on': {const pin=$('.toolbar .pin-note');if(pin)showPinned(pin,true);break;}
    case 'pin-note': {if(!detachedId)break;const enabled=target.getAttribute('aria-pressed')!=='true';const result=await bridge?.pinNote(enabled);if(result===false&&enabled)break;showPinned(target,enabled);break;}
    case 'window-maximized': case 'window-unmaximized': {const b=$('[data-action=window-restore]');b.innerHTML=icon(action==='window-maximized'?'Copy':'Square',12);b.title=action==='window-maximized'?'Restore window':'Maximize window';b.setAttribute('aria-label',b.title);break;}
    case 'window-minimize': await bridge?.windowControl('minimize');break;
    case 'window-restore': if(detachedId)await bridge?.windowControl('maximize');else exitNoteFullscreen();break;
    case 'window-close': await bridge?.windowControl('close');break;
    case 'paste-canvas': {closePopup();const data=await readClipboard();const doc=data.html?sanitizeHTML(data.html):data.text?{type:'doc',content:data.text.split(/\r?\n/).map(text=>({type:'paragraph',...(text?{content:[{type:'text',text}]}:{})}))}:data.image?{type:'doc',content:[{type:'image',attrs:{src:data.image}}]}:null;if(doc){const n=makeNote('Pasted note',palette[state.notes.length%palette.length]);addNote(n);activeEditor().commands.setContent(doc);n.doc=activeEditor().getJSON();dirtyNotes.add(n.id);changed();}break;}
    case 'new-flowchart': {closePopup();if(detachedId)break;openFlowchart(null,(diagram,preview)=>{const note=makeNote(diagram.title?.trim()||'Flowchart',palette[state.notes.length%palette.length],{type:'doc',content:[{type:'flowchart',attrs:{diagram,preview}},{type:'paragraph'}]});addNote(note);requestAnimationFrame(()=>fitNoteToContent(note.id,true));});break;}
    case 'flowchart': if(focusedNoteId||detachedId)openFlowchart(null,(diagram,preview)=>editor.chain().focus().insertContent({type:'flowchart',attrs:{diagram,preview}}).run());break;
    case 'detach-note': closePopup();await saveNow();if(bridge){if(detachedId)await bridge.attachNote(detachedId);else await bridge.detachNote(id,(()=>{const card=$('[data-card-id="'+id+'"]'),r=card?.getBoundingClientRect();return r?{width:Math.round(r.width),height:Math.round(r.height),visualScale:focusedNoteId?1:currentCanvas().zoom}:undefined;})());}else toast('Independent note windows are available in the desktop app.');break;
    case 'lists-menu': openListsMenu(target);break;
    case 'list-style': {const type=target.dataset.type,style=target.dataset.style,start=Number($('#list-start')?.value)||1;editor.view.focus();const chain=editor.chain();if(!editor.isActive(type))chain[type==='bulletList'?'toggleBulletList':'toggleOrderedList']();chain.updateAttributes(type,{listStyleType:style,...(type==='orderedList'?{start:Math.max(1,Math.min(999,start))}:{})}).run();closePopup();break;}
    case 'list-indent': closePopup();editor.chain().focus().sinkListItem('listItem').run();break;
    case 'list-outdent': closePopup();editor.chain().focus().liftListItem('listItem').run();break;
    case 'hide-to-tray': await bridge?.windowControl('close');break;
    case 'quit-app': await bridge?.windowControl('quit');break;
    case 'file-menu': openFileMenu(target);break;
    case 'format-menu': popup(target,formatMenu());break;
    case 'font-family-preset': closePopup();editor.chain().focus().setFontFamily(target.dataset.font).run();updateActive();break;
    case 'font-size-menu': openFontSizes(target);break;
    case 'font-size-preset': closePopup();applyFontSize(target.dataset.size);break;
    case 'font-smaller': changeFontSize(-2);break;
    case 'font-larger': changeFontSize(2);break;
    case 'edit-copy': await copySelection(false);break;
    case 'edit-cut': await copySelection(true);break;
    case 'edit-paste': await pasteSelection();break;
    case 'edit-select-all': closePopup();editor.chain().focus().selectAll().run();break;
    case 'style-heading': closePopup();editor.chain().focus().setHeading({level:Number(target.dataset.level)}).run();break;
    case 'style-paragraph': closePopup();editor.chain().focus().setParagraph().run();break;
    case 'new': closePopup();addNote(); break;
    case 'open': closePopup();$('#modal').close(); await importNotes(); break;
    case 'export': closePopup();openModal('Export active note','<label>File format<select name="format"><option value="pdf">PDF — ready to print or share</option><option value="html">HTML — formatted text and embedded images</option><option value="txt">Plain text — text only</option><option value="mosaic">Mosiac note — fully editable</option></select></label>',async data=>{await exportNote(data.get('format'));},'Export');break;
    case 'save': closePopup();if (await saveNow()) toast('All notes and tasks saved on this PC.'); break;
    case 'print': closePopup();openPrintPreview();break;
    case 'note-options': state.active=id;updateActive();popup(target,noteMenu(id));break;
    case 'revert-arrangement': revertArrangement();break;
    case 'arrange': closePopup();$('#modal').close(); arrangeCanvasNotes();break;
    case 'close-note': closePopup();if(detachedId){await saveNow();await bridge?.windowControl('close');}else closeNote(id); break;
    case 'lock-note': {const note=state.notes.find(n=>n.id===id);if(!note)break;note.positionLocked=!note.positionLocked;const el=$('[gs-id="'+id+'"]');grid.update(el,{locked:note.positionLocked,noMove:note.positionLocked});el.classList.toggle('note-position-locked',note.positionLocked);target.innerHTML=icon(note.positionLocked?'Lock':'LockOpen',15);target.title=note.positionLocked?'Unlock position':'Lock position';target.setAttribute('aria-label',target.title);target.setAttribute('aria-pressed',String(note.positionLocked));changed();break;}
    case 'fit-note': closePopup();await fitNoteToContent(id);break;
    case 'quick-new-note': {if(detachedId)break;const n=makeNote('Untitled note',palette[state.notes.length%palette.length]);n.quickAccess=Date.now();addNote(n);if(!await saveNow())break;await bridge?.openQuickNote?.(n.id);break;}
    case 'quick-access-note': {closePopup();const note=state.notes.find(n=>n.id===id);if(!note)break;if(inQuickAccess(note))delete note.quickAccess;else note.quickAccess=Date.now();note.updated=Date.now();dirtyNotes.add(id);refreshQuickAccessButtons(id);changed();toast(inQuickAccess(note)?(bridge?'Added to Quick Access. Hover the tab on the right screen edge, above the taskbar.':'Added to Quick Access.'):'Removed from Quick Access.');break;}
    case 'collapse-note': toggleNoteCollapse(id);break;
    case 'collapse-all': {const c=currentCanvas(),before=layoutItems();c.bulkLayout=before;for(const n of canvasNotes()){if(!n.collapsed)n.expandedHeight=before.find(p=>p.id===n.id)?.h||16;n.collapsed=true;editors.get(n.id)?.commands.blur();$('[gs-id="'+n.id+'"]')?.classList.add('note-collapsed');}const placed=before.filter(n=>n.locked).map(n=>({...n,h:2}));let x=0;for(const n of before.filter(n=>!n.locked).sort((a,b)=>a.y-b.y||a.x-b.x)){const p={...n,x,y:0,h:2};while(placed.some(q=>overlaps(p,q)))p.x=Math.max(...placed.filter(q=>overlaps(p,q)).map(q=>q.x+q.w))+1;placed.push(p);x=p.x+p.w+1;}c.bulkAfter=placed;applyNoteLayout(placed);$('#workspace').scrollTop=0;$('#workspace').scrollLeft=0;updateHeaderButtons();changed();break;}
    case 'expand-all': {const c=currentCanvas();if(c.bulkLayout){const heights=Object.fromEntries(canvasNotes().map(n=>[n.id,n.expandedHeight||16])),items=expandBulkLayout(layoutItems(),c.bulkLayout,c.bulkAfter,heights);for(const n of canvasNotes()){n.collapsed=(items.find(p=>p.id===n.id)?.h||2)<4;$('[gs-id="'+n.id+'"]')?.classList.toggle('note-collapsed',n.collapsed);}applyNoteLayout(items);delete c.bulkLayout;delete c.bulkAfter;updateHeaderButtons();changed();if(canvasNotes().some(n=>n.collapsed))toast('Some notes stay collapsed because a locked note blocks the space.');}else canvasNotes().filter(n=>n.collapsed).forEach(n=>toggleNoteCollapse(n.id));break;}
    case 'rename-note': closePopup();beginRename($(`[data-card-id="${id}"] .note-label`));break;
    case 'copy-path': {closePopup();await saveNow();const note=state.notes.find(n=>n.id===id);if(!note?.filePath){toast('This note has no saved path yet.');break;}await writeClipboard({text:note.filePath,html:esc(note.filePath)});toast('File path copied.');break;}
    case 'delete-note': {closePopup();const note=state.notes.find(n=>n.id===id);if(!note)break;openModal('Delete note?', '<p>Delete <strong>'+esc(note.title)+'</strong>?</p><p>Its managed .mosaic file will be moved to the Windows Recycle Bin. Original files opened from other folders are kept.</p>',async()=>{await saveNow();const result=bridge?await bridge.deleteNote(id):{ok:true,id};if(!result?.ok){toast('Could not delete the note.');return;}applyDeletedNote(result);toast('Note deleted.');},'Delete note');break;}
    case 'note-location': closePopup();if(bridge)await bridge.revealNote(id);break;
    case 'day-toggle': { const date=target.dataset.date;if(date===dateKey())break;state.settings.dayCollapsed[date]=!isDayCollapsed(date);refreshDays(date);break; }
    case 'notes-folder': closePopup();if(bridge)await bridge.notesFolder();break;
    case 'startup-settings': await bridge?.openStartupSettings?.();break;
    case 'copy-note': {closePopup();const e=editors.get(id),media=[];e.state.doc.descendants(node=>{if(['image','flowchart'].includes(node.type.name))media.push(node);});const onlyMedia=media.length===1&&!e.state.doc.textContent.trim();await writeClipboard({text:e.getText(),html:e.getHTML(),image:onlyMedia?(media[0].type.name==='image'?media[0].attrs.src:media[0].attrs.preview):undefined});toast('Note copied to clipboard.');break;}
    case 'fullscreen-note': closePopup();if(focusedNoteId===id)exitNoteFullscreen();else enterNoteFullscreen(id);break;
    case 'exit-note-fullscreen': if(focusedNoteId)exitNoteFullscreen();break;
    case 'planner': state.settings.planner=!state.settings.planner;applyLayout();changed();break;
    case 'settings': settings();break;
    case 'color': colorPopup(target,id);break;
    case 'note-color': updateNoteColor(id,target.dataset.color);closePopup();break;
    case 'undo': closePopup();editor.chain().focus().undo().run();break;
    case 'redo': closePopup();editor.chain().focus().redo().run();break;
    case 'clear': editor.chain().focus().clearNodes().unsetAllMarks().run();break;
    case 'toggle-hyperlinks': {closePopup();const note=state.notes.find(n=>n.id===id);if(!note)break;note.hyperlinksEnabled=!noteLinksEnabled(note);note.updated=Date.now();dirtyNotes.add(id);if(!note.hyperlinksEnabled)editors.get(id)?.view.dispatch(editors.get(id).state.tr.removeStoredMark(editors.get(id).schema.marks.link));refreshNoteLinks(id);changed();break;}
    case 'link': if(!noteLinksEnabled(activeNote())){toast('Enable hyperlinks in this note’s right-click menu first.');break;}openModal('Add a link',`<label>Web address or email link<input name="url" placeholder="https://example.com" value="${esc(editor.getAttributes('link').href || '')}" autofocus></label><p class="quiet">Leave empty to remove a link. Ctrl+click a link to open it.</p>`,data=>{ const url=data.get('url').trim(); if(!url){editor.chain().focus().extendMarkRange('link').unsetLink().run();return;} if(!/^(https?:\/\/|mailto:)/i.test(url)){toast('Start the address with https://, http://, or mailto:');return false;} editor.chain().focus().extendMarkRange('link').setLink({href:url}).run(); });break;
    case 'table': popup(target,`<div class="popup-label">TABLE</div><div class="table-size"><label>Rows<input type="number" id="table-rows" aria-label="Table rows" min="1" max="100" value="3"></label><label>Columns<input type="number" id="table-cols" aria-label="Table columns" min="1" max="100" value="3"></label></div>${[['insertTable','Insert table'],['addRowAfter','Add row below'],['addColumnAfter','Add column after'],['deleteRow','Delete row'],['deleteColumn','Delete column'],['toggleHeaderRow','Toggle header row'],['mergeCells','Merge selected cells'],['splitCell','Split cell'],['deleteTable','Remove table']].map(([cmd,label])=>`<button class="popup-item" data-action="table-command" data-command="${cmd}" ${cmd !== 'insertTable' && !editor.isActive('table')?'disabled':''}>${label}</button>`).join('')}`);break;
    case 'table-command': { const cmd=target.dataset.command;const chain=editor.chain().focus();if(cmd==='insertTable'){const rows=Number($('#table-rows').value),cols=Number($('#table-cols').value);if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||cols<1||rows>100||cols>100||rows*cols>2000){toast('Use 1–100 rows and columns, up to 2,000 cells.');return;}chain.insertTable({rows,cols,withHeaderRow:true}).run();}else chain[cmd]().run();closePopup();break; }
    case 'find': replaceTargetId=activeEditor()?.isFocused?state.active:null;$('#replace-controls').hidden=!replaceTargetId;$('#replace-all-notes').checked=false;$('#replace-context').textContent=replaceTargetId?'Contents of '+activeNote().title:'';$('#findbar').hidden=false;$('#find-input').focus();$('#find-input').select();updateSearch();break;
    case 'find-close': $('#findbar').hidden=true;editors.forEach(e=>e.view.dispatch(e.state.tr.setMeta(searchKey,'')));$$('.label-match').forEach(el=>el.classList.remove('label-match'));replaceTargetId=null;editor.commands.focus();break;
    case 'find-next': nextMatch(1);break;
    case 'find-prev': nextMatch(-1);break;
    case 'replace': replaceMatches(false);break;
    case 'replace-all': replaceMatches(true);break;
    case 'earlier': plannerAnchor=dateKey(-4,new Date(plannerAnchor+'T12:00:00'));daysBefore=1;daysAfter=2;$('#jump-day').value=plannerAnchor;renderPlanner();break;
    case 'later': plannerAnchor=dateKey(4,new Date(plannerAnchor+'T12:00:00'));daysBefore=1;daysAfter=2;$('#jump-day').value=plannerAnchor;renderPlanner();break;
    case 'planner-reset': case 'today': { {plannerAnchor=dateKey();$('#jump-day').value=plannerAnchor;daysBefore=1;daysAfter=2;renderPlanner();} $(`.day[data-date="${dateKey()}"]`)?.scrollIntoView({block:'start',behavior:'smooth'});break; }
    case 'edit-task': case 'task-options': taskOptions(id);break;
    case 'task-up': case 'task-down': { const t=state.tasks.find(t=>t.id===id);if(!t)break;const dayTasks=state.tasks.filter(x=>x.date===t.date);const i=dayTasks.findIndex(x=>x.id===id), j=i+(action==='task-up'?-1:1);if(j>=0&&j<dayTasks.length){const a=state.tasks.indexOf(t),b=state.tasks.indexOf(dayTasks[j]);[state.tasks[a],state.tasks[b]]=[state.tasks[b],state.tasks[a]];refreshDays(t.date);toast('Task order updated.');}break; }
    case 'task-remove': { const t=state.tasks.find(t=>t.id===id);if(!t){$('#modal').close();break;}state.tasks=state.tasks.filter(x=>x.id!==id);$('#modal').close();refreshDays(t.date);toast('Task removed.');break; }
    case 'modal-close': $('#modal').close();break;
    case 'trash': closePopup();openModal('Closed notes',state.trash.length ? `<p class="quiet">Closed notes stay here until you restore them.</p><div class="trash-list">${state.trash.map(n=>`<div><span class="color-dot" style="background:${n.color}"></span><span>${esc(n.title)}</span><button type="button" data-action="restore-note" data-id="${n.id}">${icon('ArchiveRestore',16)} Restore</button></div>`).join('')}</div>` : '<p>No closed notes. All your notes are here.</p>');break;
    case 'restore-note': { const i=state.trash.findIndex(n=>n.id===id);if(i<0)break;const [n]=state.trash.splice(i,1);$('#modal').close();addNote(n);toast('Note restored.');break; }
    case 'backup-canvas': {closePopup();const notes=canvasNotes(),ids=notes.map(n=>n.id),data={...state,canvases:[currentCanvas()],notes,trash:state.trash.filter(n=>n.canvasId===state.activeCanvas),tasks:[],active:ids.includes(state.active)?state.active:ids[0],visible:ids};if(bridge&&await bridge.backup(data))toast('Canvas backup saved.');break;}
    case 'backup': closePopup();if(bridge){if(await bridge.backup(state))toast('All canvases and planner backup saved.');}else toast('Backups are available in the desktop app.');break;
    case 'restore': { closePopup();if(!bridge)return;const data=await bridge.restore();if(!data)break;$('#modal').close();openModal('Restore canvases and planner?',`<p>This backup contains <strong>${data.notes.length} notes</strong> and <strong>${data.tasks.length} tasks</strong>. It will replace all current canvases and the planner.</p><p>Your current canvases and planner will be kept in a local recovery file.</p>`,async()=>{if(!saveBlocked){await saveNow();await bridge.checkpoint(state);}editors.forEach(e=>e.destroy());editors.clear();cards.clear();state=normalize(data);state.notes.forEach(n=>dirtyNotes.add(n.id));state.trash.forEach(n=>dirtyNotes.add(n.id));saveBlocked=false;renderWorkspace();renderPlanner();saveNow();toast('Workspace restored.');},'Restore workspace');break; }
    case 'help': openModal('A little guide to Mosiac',`<div class="guide"><h3>Canvases and notes</h3><p>Use the selector beside Mosaic Notes to create, rename, or switch canvases. Each keeps its view and zoom. Drag headers to move notes, use their edges to resize, and use Ctrl+plus / Ctrl+minus / Ctrl+0 to zoom or reset the canvas. Space+drag on empty canvas pans it.</p><h3>Note header</h3><p>Double-click the label to rename it, or right-click for Rename, Copy Note, color, file location, and Close. Header buttons collapse, open fullscreen, and detach the note into an independent window. Detached edits sync with the canvas; Return to canvas brings the note back.</p><h3>Writing and images</h3><p>Select text for font, size, bold, italic, underline, or strike. The list dropdown contains bullet styles, numbering, and indent/outdent. Tab and Shift+Tab nest list items. Right-click inside a note for Cut, Copy, Paste, formatting, and selection controls. Images can be pasted directly and stay embedded in rich notes.</p><h3>Flowcharts</h3><p>Open a note fullscreen, then choose Draw a flowchart. Add basic shapes, drag them into place, and drag connection points from one shape to another. Pick straight or elbow arrows, double-click shapes or arrows to edit text directly, and double-click blank canvas to place free text. Drag the corner of an inserted chart to resize it, and use Insert / update chart to save. Double-click any saved chart to edit it again. Charts stay editable through copy/paste inside Mosiac.</p><h3>Files and planner</h3><p>The folder icon opens File: Open, Save, Export, Print, Closed notes, and backups. New notes save in your Mosiac notes folder in Documents. Original text files save in place, with a rich companion beside them. The planner stays local; days show done/total counts, and Today stays open.</p><p><kbd>Ctrl+N</kbd> New note · <kbd>Ctrl+F</kbd> Find · <kbd>Ctrl+B/I/U</kbd> Format · <kbd>Ctrl+S</kbd> Save · <kbd>Esc</kbd> Exit note fullscreen</p></div>`);break;
    default: break;
  }
}

document.addEventListener('pointerdown',()=>document.documentElement.classList.remove('keyboard-navigation'),true);
document.addEventListener('keydown',event=>{if(event.key==='Tab')document.documentElement.classList.add('keyboard-navigation');},true);
document.addEventListener('click', async event => {
  if (!event.target.closest('#popup') && !event.target.closest('[data-action="color"],[data-action="table"]')) closePopup();
  const header=event.target.closest('.note-heading');
  if(header && !event.target.closest('button')) activate(header.closest('[data-card-id]')?.dataset.cardId||detachedId);
  const date=event.target.closest('[data-move-date]');if(date){$('#modal input[name="date"]').value=date.dataset.moveDate;return;}
  const button=event.target.closest('[data-action]');if(button){try{await handleAction(button.dataset.action,button);}catch(error){toast(error.message);}}
});
// Keep the selected text when clicking formatting controls.
$('.toolbar').addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
$('#popup').addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
$('#font-family').addEventListener('change',event=>{activeEditor().chain().focus().setFontFamily(event.target.value).run();updateActive();});
$('#font-size').addEventListener('change',()=>applyFontSize($('#font-size').value,false));
$('#font-size').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyFontSize(event.target.value);}if(event.key==='Escape'){event.preventDefault();activeEditor().commands.focus();updateActive();}});
$('#heading').addEventListener('change',event=>{const level=Number(event.target.value);const chain=activeEditor().chain().focus();level?chain.setHeading({level}).run():chain.setParagraph().run();updateActive();});
$('#jump-day').addEventListener('change',event=>{if(event.target.value){plannerAnchor=event.target.value;daysBefore=1;daysAfter=2;renderPlanner();}});
document.addEventListener('focusin',event=>{if(event.target.matches('.note-title') && state.active!==event.target.dataset.id)activate(event.target.dataset.id);});
function beginRename(label) {
  const input=$('.note-title',label.closest('.note-heading'));
  const note=state.notes.find(n=>n.id===input.dataset.id);if(!note)return;input.dataset.original=note.title;
  input.value=input.dataset.original;label.hidden=true;input.hidden=false;input.focus();input.select();
}
function finishRename(input,commit=true) {
  if(input.hidden)return;
  const n=state.notes.find(n=>n.id===input.dataset.id);
  const title=commit ? input.value.trim() || 'Untitled note' : input.dataset.original;
  const label=$('.note-label',input.closest('.note-heading'));
  input.hidden=true;label.hidden=false;label.textContent=title;input.value=title;
  if(n&&n.title!==title){dirtyNotes.add(n.id);n.title=title;n.updated=Date.now();editors.get(n.id)?.view.dom.setAttribute('aria-label',`Contents of ${title}`);changed();updateActive();}
}
document.addEventListener('dblclick',event=>{const label=event.target.closest('.note-label');if(label){event.preventDefault();beginRename(label);}});
document.addEventListener('focusout',event=>{if(event.target.matches('.note-title'))finishRename(event.target);});
document.addEventListener('keydown',event=>{
  if(event.target.matches('.note-label') && ['F2','Enter'].includes(event.key)){event.preventDefault();beginRename(event.target);}
  else if(event.target.matches('.note-title') && ['Enter','Escape'].includes(event.key)){
    event.preventDefault();event.stopImmediatePropagation();const input=event.target;finishRename(input,event.key==='Enter');$('.note-label',input.closest('.note-heading')).focus();
  }
},true);
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.matches('[data-note-color]'))updateNoteColor(el.dataset.noteColor,el.value);
  if(el.id==='find-input')updateSearch();
});
document.addEventListener('change',event=>{if(event.target.matches('[data-task-check]')){const t=state.tasks.find(t=>t.id===event.target.dataset.taskCheck);if(!t)return;t.done=event.target.checked;refreshDays(t.date);}});
document.addEventListener('submit',event=>{if(event.target.matches('.task-entry')){event.preventDefault();const input=$('input',event.target);const text=input.value.trim();if(!text)return;const date=event.target.dataset.date;state.tasks.push({id:uid(),text,date,done:false});refreshDays(date);$(`.task-entry[data-date="${date}"] input`).focus();}});
$('#find-input').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();nextMatch(event.shiftKey?-1:1);}});
document.addEventListener('keydown',event=>{
  if(diagramIsOpen())return;
  if((event.ctrlKey||event.metaKey)&&['+','=','-','_','0'].includes(event.key)){event.preventDefault();handleAction(event.key==='0'?'canvas-zoom-reset':['-','_'].includes(event.key)?'canvas-zoom-out':'canvas-zoom-in');return;}
  if(event.key==='Escape'){const hadPopup=!$('#popup').hidden;closePopup();if(!$('#findbar').hidden && !$('#modal').open)handleAction('find-close');else if(focusedNoteId && !$('#modal').open && !hadPopup)exitNoteFullscreen();}
  if((event.ctrlKey||event.metaKey)&&!event.altKey){const key=event.key.toLowerCase();const action=key==='n'?'new':key==='f'?'find':key==='s'?(event.shiftKey?'export':'save'):key==='o'?'open':key==='p'?'print':key==='t'&&event.shiftKey?'planner':null;if(action){event.preventDefault();if(!$('#modal').open)handleAction(action);}}
});
let dragging=null;
document.addEventListener('dragstart',event=>{
  const task=event.target.closest('.task');if(!task)return;
  dragging={type:'task',id:task.dataset.taskId};event.dataTransfer.setData('text/plain',JSON.stringify(dragging));event.dataTransfer.effectAllowed='move';task.classList.add('dragging');
});
document.addEventListener('dragover',event=>{const day=event.target.closest('.day');if(dragging && (dragging.type==='task'&&day)){event.preventDefault();event.dataTransfer.dropEffect='move';$$('.drop-target').forEach(el=>el.classList.remove('drop-target'));day.classList.add('drop-target');}});
document.addEventListener('drop',event=>{
  if(!dragging)return;event.preventDefault();const day=event.target.closest('.day');
  if(dragging.type==='task'&&day){const task=state.tasks.find(t=>t.id===dragging.id);if(!task){dragging=null;return;}const old=task.date;const before=event.target.closest('.task')?.dataset.taskId;if(before!==task.id)moveTask(state,task.id,day.dataset.date,before);refreshDays(old,day.dataset.date);}

  dragging=null;$$('.drop-target,.dragging').forEach(el=>el.classList.remove('drop-target','dragging'));
});
document.addEventListener('dragend',()=>{dragging=null;$$('.drop-target,.dragging').forEach(el=>el.classList.remove('drop-target','dragging'));});
const divider=$('#resize-planner');
divider.addEventListener('pointerdown',event=>{divider.setPointerCapture(event.pointerId);divider.classList.add('resizing');});
divider.addEventListener('pointermove',event=>{if(!divider.hasPointerCapture(event.pointerId))return;state.settings.plannerWidth=Math.max(265,Math.min(520,window.innerWidth-event.clientX));applyLayout();});
function finishPlannerResize(event){if(!divider.classList.contains('resizing'))return;divider.classList.remove('resizing');if(divider.hasPointerCapture(event.pointerId))divider.releasePointerCapture(event.pointerId);changed();}
for(const name of ['pointerup','pointercancel','lostpointercapture'])divider.addEventListener(name,finishPlannerResize);
divider.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();state.settings.plannerWidth=Math.max(265,Math.min(520,state.settings.plannerWidth+(event.key==='ArrowLeft'?20:-20)));applyLayout();changed();}});
$('#browser-import').onchange=async event=>{try{for(const file of event.target.files){const text=await file.text();if(/\.mosaic$/i.test(file.name)){const parsed=JSON.parse(text);if(parsed.format!=='mosaic-note'||parsed.version!==1||!parsed.note?.doc)throw new Error('Invalid Mosiac note file.');importOne({title:parsed.note.title,text:'',note:parsed.note});}else importOne({title:file.name.replace(/\.[^.]+$/,''),text,html:/\.html?$/i.test(file.name)});}}catch(error){toast(error.message);}event.target.value='';};
bridge?.onOpenFiles(files=>{for(const file of files){try{importOne(file);}catch(error){toast(error.message);}}});
bridge?.onFileError(message=>toast(message));
bridge?.onNoteUpdate(note=>applyRemoteNote(note));
bridge?.onAction(action=>handleAction(action).catch(error=>toast(error.message)));
applyFilePaths(loaded.files||{});
installTableInsertControls(editors);renderWorkspace();renderPlanner();if(loaded.externalFileIssues?.length)toast(loaded.externalFileIssues.join(' · '));requestAnimationFrame(()=>{const c=currentCanvas();if(!detachedId)$('#workspace').scrollTo(c.scrollX*c.zoom,c.scrollY*c.zoom);});
for(const file of loaded.changedFiles||[])importOne(file);
bridge?.ready();
if(loaded.recovered)toast('Recovered your workspace from the previous valid save.');
if(loaded.error)openModal('Your saved workspace needs attention',`<p>${esc(loaded.error)}</p><p class="storage-path">${esc(storagePath)}</p>`);
else saveNow();
let lastDay=dateKey();setInterval(()=>{if(lastDay!==dateKey()){lastDay=dateKey();renderPlanner();}},30000);

installTooltips();
if(detachedId&&new URLSearchParams(location.search).get('pinned')==='1'){const pin=$('.toolbar .pin-note');if(pin)showPinned(pin,true);}
if(detachedId&&new URLSearchParams(location.search).get('fresh')==='1')requestAnimationFrame(()=>editors.get(detachedId)?.commands.focus('end'));
if(detachedId){const syncActive=()=>document.documentElement.classList.toggle('detached-active',document.hasFocus());window.addEventListener('focus',syncActive);window.addEventListener('blur',syncActive);syncActive();}

function openPrintPreview(){
 const note=structuredClone(activeNote()),html=sanitizeHTML(activeEditor().getHTML()),preview=document.createElement('dialog');preview.className='print-preview-dialog';
 preview.innerHTML='<header><strong>Print preview</strong><div><button data-preview="pdf">Save PDF</button><button data-preview="print" class="primary">Print</button><button data-preview="close" aria-label="Close print preview">'+icon('X',16)+'</button></div></header><div class="print-preview-scroll"><article class="print-paper"><h1>'+esc(note.title)+'</h1>'+html+'</article></div><p class="print-preview-status" role="status">Only this note will be printed.</p>';
 document.body.append(preview);preview.showModal();preview.addEventListener('close',()=>preview.remove());
 preview.addEventListener('click',async event=>{const button=event.target.closest('[data-preview]');if(!button)return;const action=button.dataset.preview;if(action==='close'){preview.close();return;}button.disabled=true;try{if(bridge){const result=await bridge.print({note:{title:note.title,doc:note.doc},html,mode:action==='pdf'?'pdf':'print'});preview.querySelector('[role=status]').textContent=result?.ok?(action==='pdf'?'PDF saved.':'Sent to printer.'):result?.canceled?'Cancelled.':result?.error||'Could not print.';}else window.print();}catch(error){preview.querySelector('[role=status]').textContent=error.message;}finally{button.disabled=false;}});
}

document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='v'&&document.activeElement===$('#workspace')){event.preventDefault();handleAction('paste-canvas');}});

function dropNoteContent(source,from,to,content,x,y,copy=false){
 const target=document.elementFromPoint(x,y),card=target?.closest('.note-card'),targetEditor=card&&editors.get(card.dataset.cardId);
 if(targetEditor===source)return false;
 if(!targetEditor&&!target?.closest('#workspace'))return false;
 if(targetEditor){const hit=targetEditor.view.posAtCoords({left:x,top:y}),position=hit?.pos??targetEditor.state.doc.content.size;if(!targetEditor.chain().focus().insertContentAt(position,content).run())return false;state.active=card.dataset.cardId;updateActive();}
 else{const note=makeNote('Dropped content',palette[state.notes.length%palette.length],{type:'doc',content});const workspace=$('#workspace'),r=workspace.getBoundingClientRect(),z=currentCanvas().zoom;note.grid={x:Math.max(0,Math.floor((workspace.scrollLeft+x-r.left)/z/20)),y:Math.max(0,Math.floor((workspace.scrollTop+y-r.top)/z/20)),w:24,h:16};addNote(note);}
 if(!copy)source.commands.deleteRange({from,to});changed();return true;
}
document.addEventListener('mosaic-media-edit',event=>{const {sourceEditor:editor,pos}=event.detail;if(![...editors.values()].includes(editor)||typeof pos!=='number')return;const original=editor.state.doc.nodeAt(pos);if(original?.type.name!=='image')return;openModal('Image options',`<label>Description<input name="alt" maxlength="500" value="${esc(original.attrs.alt||'')}"></label><label>Width<input name="width" type="number" min="80" max="3000" value="${original.attrs.displayWidth||480}"></label>`,data=>{const node=editor.state.doc.nodeAt(pos);if(node!==original)return false;editor.view.dispatch(editor.state.tr.setNodeMarkup(pos,undefined,{...node.attrs,alt:data.get('alt'),displayWidth:Math.max(80,Math.min(3000,Number(data.get('width'))||480))}));});});
document.addEventListener('mosaic-media-drop',event=>{const d=event.detail;if(![...editors.values()].includes(d.sourceEditor)||typeof d.from!=='number')return;const node=d.sourceEditor.state.doc.nodeAt(d.from);if(!node||!['image','flowchart'].includes(node.type.name))return;const json=node.toJSON();const target=document.elementFromPoint(d.x,d.y)?.closest('.note-card'),destination=target&&editors.get(target.dataset.cardId),placement=destination?mediaDropPlacement(destination,d.x,d.y,d.width||node.attrs.displayWidth||480).attrs:{mediaPlacement:'center',mediaOffset:0,mediaTop:0};json.attrs={...json.attrs,...placement};dropNoteContent(d.sourceEditor,d.from,d.from+node.nodeSize,[json],d.x,d.y,d.copy);});
let textDrag=null;
document.addEventListener('dragstart',event=>{const card=event.target.closest('.note-card'),editor=card&&editors.get(card.dataset.cardId);if(!editor||editor.state.selection.empty)return;const {from,to}=editor.state.selection;textDrag={source:editor,from,to,content:editor.state.selection.content().content.toJSON()};},true);
document.addEventListener('dragover',event=>{if(textDrag&&event.target.closest('#workspace'))event.preventDefault();},true);
document.addEventListener('drop',event=>{if(textDrag&&dropNoteContent(textDrag.source,textDrag.from,textDrag.to,textDrag.content,event.clientX,event.clientY,event.ctrlKey||event.metaKey)){event.preventDefault();event.stopImmediatePropagation();textDrag=null;}},true);
document.addEventListener('dragend',()=>{textDrag=null;});

function applyDeletedNote(data){if(detachedId===data.id)return;state.notes=state.notes.filter(n=>n.id!==data.id);state.visible=state.visible.filter(id=>id!==data.id);dirtyNotes.delete(data.id);if(data.replacement&&!state.notes.some(n=>n.id===data.replacement.id))state.notes.push(data.replacement);if(!canvasNotes().length)addNote();else{if(state.active===data.id)state.active=canvasNotes()[0].id;renderWorkspace();changed();}}
bridge?.onNoteDeleted(applyDeletedNote);
