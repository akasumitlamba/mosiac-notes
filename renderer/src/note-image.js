import Image from '@tiptap/extension-image';
import {mergeAttributes} from '@tiptap/core';
import {mediaAttributes,mediaControls,mediaStyle} from './media-view';
export default Image.extend({
 addAttributes(){return {...this.parent?.(),...mediaAttributes,displayWidth:{default:null,parseHTML:el=>{const width=Number(el.getAttribute('data-display-width'));return width>=80&&width<=3000?width:null;},renderHTML:a=>a.displayWidth>=80&&a.displayWidth<=3000?{'data-display-width':a.displayWidth,style:`width:${a.displayWidth}px;max-width:100%;height:auto`}:{}}};},
 renderHTML({HTMLAttributes}){return ['img',mergeAttributes(this.options.HTMLAttributes,HTMLAttributes)];},
 addNodeView(){return ({node,editor,getPos})=>{const dom=document.createElement('figure');dom.className='note-image';dom.contentEditable='false';const img=document.createElement('img');img.src=node.attrs.src;img.alt=node.attrs.alt||'Pasted image';img.draggable=false;dom.append(img);return {dom,...mediaControls({dom,img,node,editor,getPos,kind:'image',onEdit:()=>document.dispatchEvent(new CustomEvent('mosaic-media-edit',{detail:{sourceEditor:editor,pos:getPos()}}))})};};}
});
