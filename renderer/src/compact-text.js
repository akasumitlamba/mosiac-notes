import {Extension} from '@tiptap/core';
import {Plugin} from '@tiptap/pm/state';
import {Decoration,DecorationSet} from '@tiptap/pm/view';

// Inline font marks alone leave the paragraph's larger line-box and em margins
// behind. Derive its display size from its text without rewriting saved notes.
function textSize(node){
 let largest=0,defaultSize=false;
 node.descendants(child=>{
  if(!child.isText)return;
  const value=child.marks.find(mark=>mark.type.name==='textStyle')?.attrs.fontSize;
  const match=typeof value==='string'&&value.match(/^(\d+(?:\.\d+)?)px$/);
  if(match)largest=Math.max(largest,Number(match[1]));else defaultSize=true;
 });
 if(!largest)return null;
 const base=node.type.name==='heading'?`calc(var(--editor-size) * ${{1:1.75,2:1.3,3:1.1}[node.attrs.level]||1})`:'var(--editor-size)';
 return defaultSize?`max(${base}, ${largest}px)`:`${largest}px`;
}
export const CompactText=Extension.create({
 name:'compactText',
 addProseMirrorPlugins(){return [new Plugin({props:{decorations(state){
  const decorations=[];
  state.doc.descendants((node,pos,parent,index)=>{
   if(!['paragraph','heading','listItem'].includes(node.type.name))return;
   let size=textSize(node.type.name==='listItem'?node.firstChild:node);
   if(node.type.name==='paragraph'&&!node.content.size&&parent){
    for(const direction of [-1,1]){
     for(let i=index+direction;i>=0&&i<parent.childCount;i+=direction){
      const neighbor=parent.child(i);
      if(neighbor.type.name!=='paragraph')break;
      if(neighbor.content.size){size=textSize(neighbor);break;}
     }
     if(size)break;
    }
   }
   if(node.type.name==='paragraph'&&!size)size='var(--editor-size)';
   if(size)decorations.push(Decoration.node(pos,pos+node.nodeSize,{style:`font-size:${size}`}));
  });
  return DecorationSet.create(state.doc,decorations);
 }}})];}
});
