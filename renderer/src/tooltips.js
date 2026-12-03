export function installTooltips(){
 const tip=document.createElement('div');tip.className='mosaic-tooltip';tip.id='mosaic-tooltip';tip.role='tooltip';tip.hidden=true;
 document.body.append(tip);let timer,target=null,priorDescription=null;
 function migrate(root){
  const nodes=[...(root.matches?.('[title]')?[root]:[]),...root.querySelectorAll?.('[title]')||[]];
  for(const el of nodes){const title=el.getAttribute('title');if(!title)continue;el.dataset.tooltip=title;if(!el.getAttribute('aria-label')&&el.matches('button,input,select')&&!el.textContent.trim())el.setAttribute('aria-label',title);el.removeAttribute('title');}
 }
 migrate(document.body);
 const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='attributes')migrate(record.target);else for(const node of record.addedNodes)if(node.nodeType===1&&node!==tip)migrate(node);}if(target&&!target.isConnected)hide();});
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['title']});
 function hide(){clearTimeout(timer);tip.hidden=true;if(target){if(priorDescription)target.setAttribute('aria-describedby',priorDescription);else target.removeAttribute('aria-describedby');}target=null;priorDescription=null;}
 function show(el){hide();target=el;priorDescription=el.getAttribute('aria-describedby');timer=setTimeout(()=>{
  if(!el.isConnected||el.closest('[hidden]'))return hide();
  const host=el.closest('dialog')||document.body;if(tip.parentNode!==host)host.append(tip);
  const text=el.dataset.tooltip||'';tip.replaceChildren();const match=text.match(/^(.*?)\s*\((Ctrl[^)]*|Esc|Shift[^)]*)\)$/);
  tip.append(document.createTextNode(match?match[1]:text));if(match){const key=document.createElement('kbd');key.textContent=match[2];tip.append(key);}
  const action=el.dataset.action||'',accent=/task|day|planner|today/.test(action)?'#568d7b':/new|flow|note/.test(action)?'#a27451':/delete|close|remove/.test(action)?'#af6f82':'#8670b1';
  tip.style.setProperty('--tip-accent',accent);tip.hidden=false;const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left+r.width/2-w/2))+'px';tip.style.top=(r.bottom+h+12<innerHeight?r.bottom+7:Math.max(6,r.top-h-7))+'px';el.setAttribute('aria-describedby',[priorDescription,tip.id].filter(Boolean).join(' '));
 },350);}
 document.addEventListener('pointerover',event=>{const el=event.target.closest('[data-tooltip]');if(el&&el!==target)show(el);});
 document.addEventListener('pointerout',event=>{if(target?.contains(event.target)&&!target.contains(event.relatedTarget))hide();});
 document.addEventListener('focusin',event=>{const el=event.target.closest('[data-tooltip]');if(el)show(el);});
 for(const type of ['pointerdown','keydown','scroll'])document.addEventListener(type,hide,true);
 window.addEventListener('blur',hide);
}
