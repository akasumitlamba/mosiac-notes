import {NodeSelection} from '@tiptap/pm/state';
import {icon} from './icons';
import {openImageViewer} from './image-viewer';

export const mediaAttributes={
 mediaPlacement:{default:'block',parseHTML:el=>['left','right','center'].includes(el.getAttribute('data-media-placement'))?el.getAttribute('data-media-placement'):'block',renderHTML:a=>({'data-media-placement':['left','right','center'].includes(a.mediaPlacement)?a.mediaPlacement:'block',style:mediaStyle(a)})},
 mediaTop:{default:0,parseHTML:el=>Math.max(0,Math.min(3000,Number(el.getAttribute('data-media-top'))||0)),renderHTML:a=>({'data-media-top':Math.max(0,Math.min(3000,Number(a.mediaTop)||0))})},
 mediaOffset:{default:0,parseHTML:el=>Math.max(0,Math.min(3000,Number(el.getAttribute('data-media-offset'))||0)),renderHTML:a=>({'data-media-offset':Math.max(0,Math.min(3000,Number(a.mediaOffset)||0))})}
};
export function mediaStyle(attrs){
 const placement=['left','right','center'].includes(attrs.mediaPlacement)?attrs.mediaPlacement:'block';
 const offset=Math.max(0,Math.min(3000,Number(attrs.mediaOffset)||0));
 const width=Math.max(80,Math.min(3000,Number(attrs.displayWidth)||Number(attrs.width)||480)),top=Math.max(0,Math.min(3000,Number(attrs.mediaTop)||0));
 if(placement==='center')return 'float:none;margin:8px auto;clear:both;';
 return placement==='block'?'':`float:${placement};margin-${placement}:min(${offset}px,max(0px,calc(100% - ${width}px - 16px)));margin-top:${top+8}px;shape-outside:inset(${top}px 0 0 0);max-width:calc(100% - 16px);`;
}
export function mediaDropPlacement(editor,x,y,preferredWidth=480){
 const root=editor.view.dom,rect=root.getBoundingClientRect(),style=getComputedStyle(root),scale=rect.width/root.offsetWidth,padLeft=parseFloat(style.paddingLeft)||0,padRight=parseFloat(style.paddingRight)||0,available=root.clientWidth-padLeft-padRight,center=(x-rect.left)/scale-padLeft,placement=Math.abs(center-available/2)<available*.12?'center':center<available/2?'left':'right',width=Math.max(80,Math.min(preferredWidth,available*(placement==='center'?1:.55)));
 const hit=editor.view.posAtCoords({left:x,top:y}),resolved=hit&&editor.state.doc.resolve(hit.pos),target=resolved?.depth?resolved.before(1):(hit?.pos??editor.state.doc.content.size),anchor=editor.view.nodeDOM(target),anchorRect=anchor instanceof Element?anchor.getBoundingClientRect():null,lineHeight=parseFloat(style.lineHeight)||24,maxTop=anchorRect?Math.max(0,anchorRect.height/scale-lineHeight):0;
 return {target,attrs:{displayWidth:Math.round(width),mediaPlacement:placement,mediaOffset:placement==='center'?0:Math.round(Math.max(0,Math.min(available-width-16,placement==='left'?center-width/2:available-center-width/2))),mediaTop:placement==='center'?0:Math.round(Math.max(0,Math.min(3000,maxTop,anchorRect?(y-anchorRect.top)/scale:0)))}};
}
export function mediaControls({dom,img,node,editor,getPos,kind,onEdit}){
 dom.classList.add('note-media');dom.dataset.mediaPlacement=node.attrs.mediaPlacement||'block';
 dom.selectMedia=()=>{const pos=getPos();if(typeof pos!=='number')return;editor.storage.mediaSelectedPos=pos;editor.commands.setNodeSelection(pos);dom.classList.add('media-selected');};
 dom.addEventListener('mousedown',event=>{if(!event.target.closest('.media-actions,.media-resize')&&!(event.button===2&&!editor.state.selection.empty&&!editor.state.selection.node)){event.preventDefault();event.stopPropagation();dom.selectMedia();editor.view.focus();}});
 const placement=mediaStyle(node.attrs);if(placement)dom.style.cssText+=';'+placement;
 const size=node.attrs.displayWidth||node.attrs.width;if(Number.isFinite(Number(size))&&Number(size)>=80&&Number(size)<=3000)dom.style.width=Math.round(Number(size))+'px';
 function persist(attrs){const pos=getPos();if(typeof pos!=='number')return;const tr=editor.state.tr,current=tr.doc.nodeAt(pos);if(!current)return;tr.setNodeMarkup(pos,undefined,{...current.attrs,...attrs});editor.view.dispatch(tr);}
 const frame=document.createElement('div');frame.className='media-frame';img.before(frame);frame.append(img);
 const controls=document.createElement('div');controls.className='media-actions';
 const edit=document.createElement('button');edit.type='button';edit.className='media-edit';edit.title=kind==='flowchart'?'Edit flowchart':'Image options';edit.setAttribute('aria-label',kind==='flowchart'?'Edit flowchart':'Image options');edit.innerHTML=icon('Pencil',14);edit.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();onEdit?.();});
 const inline=document.createElement('button');inline.type='button';inline.title='Return to normal text flow';inline.setAttribute('aria-label',`Put ${kind} in text flow`);inline.innerHTML=icon('AlignLeft',14);inline.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();persist({mediaPlacement:'block',mediaOffset:0,mediaTop:0});});const view=document.createElement('button');view.type='button';view.className='media-view';view.title='View full size';view.setAttribute('aria-label',kind==='flowchart'?'View flowchart full size':'View image full size');view.innerHTML=icon('Expand',14);view.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openImageViewer(img.src,img.alt);});
 controls.append(view,edit,inline);for(const [placement,symbol]of [['left','AlignLeft'],['center','AlignCenter'],['right','AlignRight']]){const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',`Align ${kind} ${placement}`);button.title=`Align ${placement}`;button.innerHTML=icon(symbol,14);button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const root=editor.view.dom,style=getComputedStyle(root),available=root.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);persist({mediaPlacement:placement,mediaOffset:0,mediaTop:0,...(placement==='center'?{}:{displayWidth:Math.round(Math.max(80,Math.min(dom.offsetWidth,available*.55)))})});});controls.append(button);}frame.append(controls);
 if(kind==='image')dom.addEventListener('dblclick',event=>{if(event.target.closest('.media-actions,.media-resize'))return;event.preventDefault();onEdit?.();});
 let resize=null,drag=null;
 for(const edge of ['nw','n','ne','e','se','s','sw','w']){
  const handle=document.createElement('button');handle.type='button';handle.className=`media-resize media-resize-${edge}`;handle.dataset.edge=edge;handle.setAttribute('aria-label',`Resize ${kind}${edge==='se'?'':' '+edge}`);handle.title=`Resize ${kind}`;frame.append(handle);
  handle.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();const rect=dom.getBoundingClientRect();resize={x:event.clientX,y:event.clientY,width:dom.offsetWidth,scale:rect.width/dom.offsetWidth,ratio:img.offsetWidth/Math.max(1,img.offsetHeight),before:dom.style.width};handle.setPointerCapture(event.pointerId);dom.classList.add('media-resizing');});
  handle.addEventListener('pointermove',event=>{if(!resize)return;event.preventDefault();const dx=(event.clientX-resize.x)/resize.scale,dy=(event.clientY-resize.y)/resize.scale;let delta=edge==='n'?-dy*resize.ratio:edge==='s'?dy*resize.ratio:edge==='w'?-dx:edge==='e'?dx:Math.abs(dx)>Math.abs(dy)?dx*(edge.includes('w')?-1:1):dy*resize.ratio*(edge.includes('n')?-1:1);dom.style.width=Math.round(Math.max(80,Math.min(3000,resize.width+delta)))+'px';});
  const finish=(event,cancel=false)=>{if(!resize)return;const previous=resize;resize=null;dom.classList.remove('media-resizing');if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);if(cancel)dom.style.width=previous.before;else persist({displayWidth:parseFloat(dom.style.width)||dom.offsetWidth});};
  handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',event=>finish(event,true));handle.addEventListener('lostpointercapture',finish);
  handle.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopPropagation();persist({displayWidth:Math.max(80,Math.min(3000,dom.offsetWidth+(['ArrowLeft','ArrowUp'].includes(event.key)?-20:20)))});});
 }
 dom.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('.media-actions,.media-resize'))return;event.preventDefault();event.stopPropagation();dom.selectMedia();editor.view.focus();drag={x:event.clientX,y:event.clientY,ghost:null,moved:false};dom.setPointerCapture(event.pointerId);
 });
 dom.addEventListener('pointermove',event=>{if(!drag)return;if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;event.preventDefault();event.stopPropagation();if(!drag.moved){drag.moved=true;drag.ghost=img.cloneNode();drag.ghost.className='media-drag-ghost';drag.ghost.style.width=Math.min(320,dom.getBoundingClientRect().width)+'px';document.body.append(drag.ghost);dom.classList.add('media-moving');dom.style.opacity='.5';}drag.ghost.style.left=event.clientX+'px';drag.ghost.style.top=event.clientY+'px';});
 const stopMove=(event,cancel=false)=>{
  if(!drag)return;const previous=drag;drag=null;previous.ghost?.remove();dom.style.opacity='';dom.classList.remove('media-moving');if(dom.hasPointerCapture(event.pointerId))dom.releasePointerCapture(event.pointerId);
  if(cancel||!previous.moved)return;
  const root=editor.view.dom,rect=root.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom){document.dispatchEvent(new CustomEvent('mosaic-media-drop',{detail:{sourceEditor:editor,from:getPos(),x:event.clientX,y:event.clientY,copy:event.ctrlKey||event.metaKey,width:dom.offsetWidth}}));return;}
  const from=getPos();if(typeof from!=='number')return;const current=editor.state.doc.nodeAt(from);if(!current)return;const placement=mediaDropPlacement(editor,event.clientX,event.clientY,dom.offsetWidth);let target=placement.target;if(target>from&&target<from+current.nodeSize)target=from;
  const attrs={...current.attrs,...placement.attrs},tr=editor.state.tr;if(!(event.ctrlKey||event.metaKey))tr.delete(from,from+current.nodeSize);const at=tr.mapping.map(target,-1);tr.insert(at,current.type.create(attrs,current.content,current.marks));tr.setSelection(NodeSelection.create(tr.doc,at));editor.view.dispatch(tr);editor.view.focus();
 };
 dom.addEventListener('pointerup',event=>stopMove(event));dom.addEventListener('pointercancel',event=>stopMove(event,true));dom.addEventListener('lostpointercapture',event=>stopMove(event,true));
 return {selectNode:()=>{dom.classList.add('ProseMirror-selectednode');if(editor.storage.mediaSelectedPos===getPos())dom.classList.add('media-selected');},deselectNode:()=>{dom.classList.remove('ProseMirror-selectednode','media-selected');if(editor.storage.mediaSelectedPos===getPos())delete editor.storage.mediaSelectedPos;},stopEvent:event=>!!event.target.closest('.media-actions,.media-resize'),ignoreMutation:()=>true,destroy:()=>{drag?.ghost?.remove();drag=null;resize=null;}};
}
