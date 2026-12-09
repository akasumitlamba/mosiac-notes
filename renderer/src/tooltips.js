export function installTooltips(){
 const tip=document.createElement('div');tip.className='mosaic-tooltip';tip.id='mosaic-tooltip';tip.role='tooltip';tip.hidden=true;
 document.body.append(tip);let timer,watch,target=null,source=null,priorDescription=null;
 function migrate(root){
  const nodes=[...(root.matches?.('[title]')?[root]:[]),...root.querySelectorAll?.('[title]')||[]];
  for(const el of nodes){const title=el.getAttribute('title');if(!title)continue;el.dataset.tooltip=title;if(!el.getAttribute('aria-label')&&el.matches('button,input,select')&&!el.textContent.trim())el.setAttribute('aria-label',title);el.removeAttribute('title');}
 }
 migrate(document.body);
 const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='attributes')migrate(record.target);else for(const node of record.addedNodes)if(node.nodeType===1&&node!==tip)migrate(node);}if(target&&!target.isConnected)hide();});
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['title']});
 // A tooltip belongs to an element that is still on screen and, when opened by the
 // pointer, still under it. Re-render, hide or move the element and it goes away.
 function stillValid(){if(!target?.isConnected||target.closest('[hidden]')||!target.getClientRects().length)return false;if(source==='pointer')return target.matches(':hover');return document.activeElement===target||target.contains(document.activeElement);}
 function hide(){clearTimeout(timer);clearInterval(watch);tip.hidden=true;if(target){if(priorDescription)target.setAttribute('aria-describedby',priorDescription);else target.removeAttribute('aria-describedby');}target=null;source=null;priorDescription=null;}
 function show(el,from){hide();target=el;source=from;priorDescription=el.getAttribute('aria-describedby');timer=setTimeout(()=>{
  if(!stillValid())return hide();
  const host=el.closest('dialog')||document.body;if(tip.parentNode!==host)host.append(tip);
  const text=el.dataset.tooltip||'';tip.replaceChildren();const match=text.match(/^(.*?)\s*\((Ctrl[^)]*|Esc|Shift[^)]*)\)$/);
  tip.append(document.createTextNode(match?match[1]:text));if(match){const key=document.createElement('kbd');key.textContent=match[2];tip.append(key);}
  tip.hidden=false;const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left+r.width/2-w/2))+'px';tip.style.top=(r.bottom+h+12<innerHeight?r.bottom+7:Math.max(6,r.top-h-7))+'px';el.setAttribute('aria-describedby',[priorDescription,tip.id].filter(Boolean).join(' '));
  watch=setInterval(()=>{if(!stillValid())hide();},150);
 },400);}
 document.addEventListener('pointerover',event=>{if(event.pointerType==='touch')return;const el=event.target.closest?.('[data-tooltip]');if(el&&el!==target)show(el,'pointer');else if(!el&&target&&source==='pointer')hide();});
 document.addEventListener('pointerout',event=>{if(target&&source==='pointer'&&!target.contains(event.relatedTarget))hide();});
 document.documentElement.addEventListener('pointerleave',hide);
 // Only keyboard focus shows a tooltip; focus moved by a click or restored after a dialog does not.
 document.addEventListener('focusin',event=>{const el=event.target.closest?.('[data-tooltip]');if(el&&event.target.matches(':focus-visible')&&document.documentElement.classList.contains('keyboard-navigation'))show(el,'focus');});
 document.addEventListener('focusout',event=>{if(target&&source==='focus'&&!target.contains(event.relatedTarget))hide();});
 for(const type of ['pointerdown','keydown','scroll','wheel'])document.addEventListener(type,()=>{if(target)hide();},true);
 window.addEventListener('blur',hide);
}
