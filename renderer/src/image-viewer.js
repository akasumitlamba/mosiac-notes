import {icon} from './icons';

// Full-window preview of an embedded image at its real resolution.
// Opens fitted to the window; click the image or "Actual size" to read details at 100%.
export function openImageViewer(src,alt=''){
 if(!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src||''))return;
 document.querySelector('.image-viewer')?.close();
 const viewer=document.createElement('dialog');viewer.className='image-viewer';viewer.setAttribute('aria-label','Image preview');
 viewer.innerHTML=`<div class="image-viewer-bar"><span class="image-viewer-size"></span><button type="button" data-viewer="zoom-out" aria-label="Zoom out">${icon('ZoomOut',16)}</button><button type="button" data-viewer="fit" class="image-viewer-mode">Fit</button><button type="button" data-viewer="zoom-in" aria-label="Zoom in">${icon('ZoomIn',16)}</button><button type="button" data-viewer="actual">Actual size</button><button type="button" data-viewer="close" aria-label="Close image preview (Esc)">${icon('X',16)}</button></div><div class="image-viewer-stage"><img alt=""></div>`;
 const img=viewer.querySelector('img'),stage=viewer.querySelector('.image-viewer-stage');img.alt=alt||'Image preview';img.src=src;img.draggable=false;
 let scale=null,suppressClick=false;// null = fit to window
 const dpr=()=>window.devicePixelRatio||1;
 function fitScale(){const w=img.naturalWidth/dpr(),h=img.naturalHeight/dpr();if(!w||!h)return 1;return Math.min(1,(stage.clientWidth-32)/w,(stage.clientHeight-32)/h);}
 function apply(anchor){
  const current=scale??fitScale(),w=img.naturalWidth/dpr()*current,h=img.naturalHeight/dpr()*current;
  const before=anchor&&{x:(stage.scrollLeft+anchor.x)/Math.max(1,img.offsetWidth),y:(stage.scrollTop+anchor.y)/Math.max(1,img.offsetHeight)};
  img.style.width=Math.round(w)+'px';img.style.height=Math.round(h)+'px';stage.classList.toggle('zoomed',w>stage.clientWidth||h>stage.clientHeight);
  viewer.querySelector('.image-viewer-size').textContent=`${img.naturalWidth} × ${img.naturalHeight} px · ${Math.round(current*100)}%`;
  viewer.querySelector('[data-viewer=fit]').classList.toggle('pressed',scale===null);viewer.querySelector('[data-viewer=actual]').classList.toggle('pressed',scale===1);
  if(before){stage.scrollLeft=before.x*img.offsetWidth-anchor.x;stage.scrollTop=before.y*img.offsetHeight-anchor.y;}
 }
 function zoom(next,anchor){scale=Math.max(.05,Math.min(8,next));if(Math.abs(scale-fitScale())<.005)scale=null;apply(anchor||{x:stage.clientWidth/2,y:stage.clientHeight/2});}
  viewer.addEventListener('click',event=>{
  if(suppressClick){suppressClick=false;return;}
  const action=event.target.closest('[data-viewer]')?.dataset.viewer;
  if(action==='close'||event.target===stage||event.target===viewer){viewer.close();return;}
  if(action==='fit'){scale=null;apply();}else if(action==='actual')zoom(1);else if(action==='zoom-in')zoom((scale??fitScale())*1.25);else if(action==='zoom-out')zoom((scale??fitScale())/1.25);
  else if(event.target===img){const rect=stage.getBoundingClientRect(),anchor={x:event.clientX-rect.left,y:event.clientY-rect.top};if(scale===null&&fitScale()<1)zoom(1,anchor);else{scale=null;apply();}}
 });
 stage.addEventListener('wheel',event=>{if(!event.ctrlKey)return;event.preventDefault();const rect=stage.getBoundingClientRect();zoom((scale??fitScale())*(event.deltaY<0?1.15:1/1.15),{x:event.clientX-rect.left,y:event.clientY-rect.top});},{passive:false});
 let pan=null;
 stage.addEventListener('pointerdown',event=>{if(event.button!==0||!stage.classList.contains('zoomed')||event.target!==img)return;pan={x:event.clientX,y:event.clientY,left:stage.scrollLeft,top:stage.scrollTop,moved:false};stage.setPointerCapture(event.pointerId);});
 stage.addEventListener('pointermove',event=>{if(!pan)return;const dx=event.clientX-pan.x,dy=event.clientY-pan.y;if(Math.abs(dx)+Math.abs(dy)>3)pan.moved=true;stage.scrollLeft=pan.left-dx;stage.scrollTop=pan.top-dy;});
 stage.addEventListener('pointerup',()=>{if(pan?.moved)suppressClick=true;pan=null;});
 const resize=()=>{if(scale===null)apply();};window.addEventListener('resize',resize);
 viewer.addEventListener('close',()=>{window.removeEventListener('resize',resize);viewer.remove();});
 document.body.append(viewer);viewer.showModal();
 if(img.complete)apply();else img.addEventListener('load',()=>apply(),{once:true});
 viewer.querySelector('[data-viewer=close]').focus({preventScroll:true});
 return viewer;
}
