export const palette = ['#fff3cc','#e7e2ff','#dcefe5','#fce1d9','#dcedfa','#f5dfee','#f1ede4','#fff8e7','#e8f5df','#d7f0ef','#e5ebff','#ffe4ee','#f5e9ce','#eee4d8','#dfe5df','#e4e4e8','#f2cba6','#dbb8cc','#b8d8cc','#a8cce3','#c2b6e8','#536878','#4b435e','#35584e','#65434f','#473f35','#3e4654','#262730'];
export const uid = () => crypto.randomUUID();
export function dateKey(offset = 0, base = new Date()) { const d = new Date(base); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function makeNote(title = 'Untitled note', color = palette[0], doc) { return { id: uid(), title, color, doc: doc || { type: 'doc', content: [{ type: 'paragraph' }] }, updated: Date.now() }; }
export function initialState() {
  const a = makeNote('A little room to think', palette[0], { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Make space for your ideas.' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Your notes, side by side. Your day, a little clearer.' }] },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'A few things to try' }] },
    { type: 'bulletList', content: ['Create a note with the + button or Ctrl+N.', 'Drag note headers to arrange your grid.', 'Resize notes by dragging their edges or corners.', 'Drag tasks between days in your daily planner.'].map(text => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) },
    { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'italic' }], text: 'Everything saves on this PC automatically. No account required.' }] }
  ] });
  const b = makeNote('The next good idea', palette[1], { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Start with a small thought.' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'A project, a list, a question — this space is yours.' }] }] });
  return { version: 1, notes: [a, b], active: a.id, visible: [a.id, b.id], layout: 'grid', tasks: [], trash: [], settings: { theme: 'light', background: '#eeede8', font: 'Segoe UI', fontSize: 16, planner: true, plannerWidth: 320, columns: 0 } };
}
export function normalize(data) {
  data.settings = { theme: 'light', background: '#eeede8', font: 'Segoe UI', fontSize: 16, planner: true, plannerWidth: 320, columns: 0, ...data.settings };
  data.settings.fontSize = Math.max(12, Math.min(28, Number(data.settings.fontSize) || 16));
  data.settings.plannerWidth = Math.max(265, Math.min(520, Number(data.settings.plannerWidth) || 320));
  data.settings.columns = Math.max(0, Math.min(6, Number(data.settings.columns) || 0));
  if (!/^#[a-f0-9]{6}$/i.test(data.settings.background)) data.settings.background = '#eeede8';
  if (!['Segoe UI', 'Georgia', 'Consolas', 'Arial'].includes(data.settings.font)) data.settings.font = 'Segoe UI';
  data.settings.dayCollapsed = data.settings.dayCollapsed && typeof data.settings.dayCollapsed==='object' ? data.settings.dayCollapsed : {};
  if(!Array.isArray(data.canvases)||!data.canvases.length)data.canvases=[{id:'canvas-main',name:'Canvas 1',zoom:1,manualGrid:!!data.settings.manualGrid,gridColumns:data.settings.gridColumns||12}];
  if(!data.canvases.some(c=>c.id===data.activeCanvas))data.activeCanvas=data.canvases[0].id;
  for(const c of data.canvases){c.zoom=Math.max(.25,Math.min(2,Number(c.zoom)||1));c.scrollX=Math.max(0,Number(c.scrollX)||0);c.scrollY=Math.max(0,Number(c.scrollY)||0);c.worldRows=Math.max(80,Math.min(10000,Number(c.worldRows)||80));c.worldColumns=Math.max(48,Math.min(4096,Number(c.worldColumns)||48));}
  for(const n of [...data.notes,...data.trash])if(!data.canvases.some(c=>c.id===n.canvasId))n.canvasId=data.canvases[0].id;
  data.layout = 'grid';
  data.visible = data.notes.map(n=>n.id);
  if(data.settings.gridUnit!==42&&data.settings.gridUnit!==20){const ratio=(data.settings.gridUnit||28)/42;for(const n of [...data.notes,...data.trash])if(n.grid){n.grid.y=Math.round(n.grid.y*ratio);n.grid.h=Math.max(4,Math.round(n.grid.h*ratio));}data.settings.gridUnit=42;}
  for(const c of data.canvases){if(c.snapVersion===2)continue;const oldWidth=Number(c.cellWidth)||80;for(const n of [...data.notes,...data.trash].filter(n=>n.canvasId===c.id)){if(n.grid)n.grid={x:Math.max(0,Math.round(n.grid.x*oldWidth/20)),y:Math.max(0,Math.round(n.grid.y*42/20)),w:Math.max(8,Math.round(n.grid.w*oldWidth/20)),h:n.collapsed?2:Math.max(8,Math.round(n.grid.h*42/20))};if(n.expandedHeight)n.expandedHeight=Math.max(8,Math.round(n.expandedHeight*42/20));}c.cellWidth=20;c.snapVersion=2;c.worldVersion=1;c.worldColumns=Math.max(80,...data.notes.filter(n=>n.canvasId===c.id&&n.grid).map(n=>n.grid.x+n.grid.w+8));c.gridColumns=c.worldColumns;}data.settings.gridUnit=20;
  for(const n of [...data.notes,...data.trash])n.hyperlinksEnabled=n.hyperlinksEnabled!==false;
  for(const n of data.notes){n.collapsed=!!n.collapsed;if(n.grid && !['x','y','w','h'].every(k=>Number.isInteger(n.grid[k]) && n.grid[k]>=0 && n.grid[k]<=10000))delete n.grid;}
  data.visible = data.visible.filter(id => data.notes.some(n => n.id === id));
  if (!data.visible.length) data.visible = [data.active];
  return data;
}
export function moveTask(state, id, date, beforeId) {
  const index = state.tasks.findIndex(t => t.id === id); if (index < 0) return;
  const [task] = state.tasks.splice(index, 1); task.date = date;
  const before = beforeId && state.tasks.findIndex(t => t.id === beforeId);
  if (typeof before === 'number' && before >= 0) state.tasks.splice(before, 0, task); else state.tasks.push(task);
}
