import DOMPurify from 'dompurify';
import {validImage} from '../shared/image-security.mjs';
const colors=/^(#[0-9a-f]{3,8}|[a-z]{1,24}|(?:rgb|hsl)a?\([0-9.,%\s+-]+\))$/i;
DOMPurify.addHook('afterSanitizeAttributes',node=>{
 if(node.nodeType!==1)return;
 const style=node.style,safe={};if(style){for(const key of ['color','background-color']){const value=style.getPropertyValue(key);if(value&&value.length<=80&&colors.test(value))safe[key]=value;}
 const family=style.fontFamily.split(',')[0].trim().replace(/^['"]|['"]$/g,'');if(['Segoe UI','Georgia','Arial','Consolas'].includes(family))safe['font-family']=family;
 const size=style.fontSize.match(/^(\d+(?:\.\d+)?)(px|pt)$/);if(size)safe['font-size']=Math.max(8,Math.min(96,Math.round(+size[1]*(size[2]==='pt'?4/3:1))))+'px';
 for(const [key,values] of Object.entries({'font-weight':['bold','normal','400','500','600','700'],'font-style':['italic','normal'],'text-decoration':['underline','line-through','none'],'text-align':['left','right','center','justify']})){const value=style.getPropertyValue(key);if(values.includes(value))safe[key]=value;}
 node.removeAttribute('style');for(const [key,value] of Object.entries(safe))node.style.setProperty(key,value);}
 if(node.tagName==='IMG'&&!validImage(node.getAttribute('src')||''))node.removeAttribute('src');
 if(node.hasAttribute('data-preview')&&!validImage(node.getAttribute('data-preview'),true))node.removeAttribute('data-preview');
 if(node.tagName==='A'){try{const url=new URL(node.getAttribute('href'));if(!['http:','https:','mailto:'].includes(url.protocol)||url.username||url.password)node.removeAttribute('href');}catch{node.removeAttribute('href');}}
});
export function sanitizeHTML(html){if(typeof html!=='string'||html.length>200*1024*1024)throw new Error('Pasted HTML is too large.');return DOMPurify.sanitize(html,{USE_PROFILES:{html:true},FORBID_TAGS:['style','form','input','button','video','audio','source','iframe','object','embed','base','meta','link'],FORBID_ATTR:['srcset','contenteditable','autofocus'],ALLOW_DATA_ATTR:true});}
