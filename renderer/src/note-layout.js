export const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const geometry=n=>({id:n.id,x:n.x,y:n.y,w:n.w,h:n.h,locked:!!n.locked});
const same=(a,b)=>a&&b&&['x','y','w','h'].every(k=>a[k]===b[k]);

// Only vertical displacement is allowed for neighboring notes. Locked notes and
// the actively edited note are anchors; other notes retain their columns.
function settle(items,id){
 const anchors=items.filter(n=>n.locked||n.id===id),placed=[...anchors];
 for(const n of items.filter(n=>!n.locked&&n.id!==id).sort((a,b)=>a.y-b.y||a.x-b.x)){
  for(let attempts=0;attempts<=items.length;attempts++){
   const hits=placed.filter(p=>overlaps(n,p));if(!hits.length)break;
   n.y=Math.max(...hits.map(p=>p.y+p.h));
  }
  placed.push(n);
 }
 return items;
}
export function resizeLayout(items,id,wanted,direction='se'){
 const result=items.map(geometry),active=result.find(n=>n.id===id);if(!active)return result;
 const original={...active},locks=result.filter(n=>n.locked&&n.id!==id);
 const w=Math.max(8,Math.round(wanted.w??active.w)),h=Math.max(2,Math.round(wanted.h??active.h));
 const preferred={...active,...wanted,w,h};
 const xs=[preferred.x,original.x,original.x+original.w-w,...locks.flatMap(n=>[n.x-w,n.x+n.w])];
 const ys=[preferred.y,original.y,original.y+original.h-h,...locks.flatMap(n=>[n.y-h,n.y+n.h])];
 const candidates=[];
 for(const x of new Set(xs))for(const y of new Set(ys)){
  const next={...preferred,x,y};if(active.locked&&(x!==original.x||y!==original.y))continue;if(x<0||y<0||x+w>4096||y+h>10000)continue;
  if(w>=original.w&&(x>original.x||x+w<original.x+original.w))continue;
  if(h>=original.h&&(y>original.y||y+h<original.y+original.h))continue;
  if(!direction.includes('w')&&!direction.includes('e')&&x!==original.x)continue;
  if(!direction.includes('n')&&!direction.includes('s')&&y!==original.y)continue;
  if(locks.some(n=>overlaps(next,n)))continue;
  candidates.push(next);
 }
 candidates.sort((a,b)=>Math.abs(a.x-preferred.x)+Math.abs(a.y-preferred.y)-Math.abs(b.x-preferred.x)-Math.abs(b.y-preferred.y));
 Object.assign(active,candidates[0]||original);
 return settle(result,id);
}
export function collapseLayout(items,id,height,snapshot=null){
 const before=items.map(geometry),active=before.find(n=>n.id===id);if(!active)return {items:before,snapshot:null};
 let next=before.map(geometry);const expanding=height>active.h;
 const priorTarget=snapshot?.after?.find(n=>n.id===id);
 if(expanding&&same(active,priorTarget)){
  for(const n of next){if(n.id===id||n.locked)continue;const after=snapshot.after.find(p=>p.id===n.id),prior=snapshot.before.find(p=>p.id===n.id);if(same(n,after)&&prior)Object.assign(n,prior,{locked:n.locked});}
 }
 const target=next.find(n=>n.id===id);target.h=height;
 if(!expanding){
  const delta=active.h-height;
  for(const n of next.filter(n=>n.id!==id&&!n.locked).sort((a,b)=>a.y-b.y)){
   if(n.y<active.y+active.h||n.x>=active.x+active.w||n.x+n.w<=active.x)continue;
   const floor=Math.max(0,n.y-delta);let y=floor;
   for(const blocker of next.filter(p=>p.id!==n.id&&p.y<n.y&&p.x<n.x+n.w&&p.x+p.w>n.x))if(blocker.y+blocker.h>y)y=blocker.y+blocker.h;
   n.y=Math.min(n.y,y);
  }
 }
 target.h=active.h;
 const resolved=resizeLayout(next,id,{x:active.x,y:active.y,w:active.w,h:height},'s');
 return {items:resolved,snapshot:expanding?null:{before:before.filter(n=>n.id===id||!same(n,resolved.find(p=>p.id===n.id))),after:resolved.filter(n=>n.id===id||!same(n,before.find(p=>p.id===n.id))).map(geometry)}};
}

export function expandBulkLayout(items,before,after,heights){let result=items.map(n=>{const previous=before?.find(p=>p.id===n.id),small=after?.find(p=>p.id===n.id);return {...geometry(n),...(!n.locked&&same(n,small)&&previous?{x:previous.x,y:previous.y,w:previous.w}:{})};});result=settle(result,'');for(const n of [...result].sort((a,b)=>Number(b.locked)-Number(a.locked)||a.y-b.y)){const current=result.find(p=>p.id===n.id);result=resizeLayout(result,n.id,{x:current.x,y:current.y,w:current.w,h:Math.max(4,heights[n.id]||16)},'s');}return result;}
