// Orthogonal routing between the two shapes. Ports stay fixed when shapes swap sides.
const vectors={top:[0,-1],right:[1,0],bottom:[0,1],left:[-1,0]};
export function connectorPort(node,port){return port==='top'?{x:node.x+node.w/2,y:node.y}:port==='right'?{x:node.x+node.w,y:node.y+node.h/2}:port==='bottom'?{x:node.x+node.w/2,y:node.y+node.h}:{x:node.x,y:node.y+node.h/2};}
const inside=(p,r)=>p.x>r.x&&p.x<r.x+r.w&&p.y>r.y&&p.y<r.y+r.h;
function crosses(a,b,r){return a.y===b.y?a.y>r.y&&a.y<r.y+r.h&&Math.max(a.x,b.x)>r.x&&Math.min(a.x,b.x)<r.x+r.w:a.x>r.x&&a.x<r.x+r.w&&Math.max(a.y,b.y)>r.y&&Math.min(a.y,b.y)<r.y+r.h;}
const direction=(a,b)=>a.x===b.x?(b.y>a.y?1:3):(b.x>a.x?0:2);
const vectorDirection=v=>v[0]?(v[0]>0?0:2):(v[1]>0?1:3);
function routeConnectorUncached(a,b,fromPort,toPort){
 const start=connectorPort(a,fromPort),end=connectorPort(b,toPort),v=vectors[fromPort],u=vectors[toPort];
 // Leave a usable corridor even when the actual shapes are only a few pixels apart.
 const separation=Math.max(b.x-a.x-a.w,a.x-b.x-b.w,b.y-a.y-a.h,a.y-b.y-b.h,0);
 const padding=Math.min(14,separation/4),stub=separation>0?Math.min(22,separation/3):22;
 const p={x:start.x+v[0]*stub,y:start.y+v[1]*stub},q={x:end.x+u[0]*stub,y:end.y+u[1]*stub};
 const obstacles=[a,b].map(n=>({x:n.x-padding,y:n.y-padding,w:n.w+padding*2,h:n.h+padding*2}));
 // Truly overlapping shapes may hide a port. Even then never emit a diagonal elbow.
 const fallback=()=>[start,p,{x:p.x,y:q.y},q,end].filter((point,i,all)=>!i||point.x!==all[i-1].x||point.y!==all[i-1].y);
 const xs=[...new Set([p.x,q.x,(p.x+q.x)/2,...obstacles.flatMap(r=>[r.x,r.x+r.w])])].sort((a,b)=>a-b);
 const ys=[...new Set([p.y,q.y,(p.y+q.y)/2,...obstacles.flatMap(r=>[r.y,r.y+r.h])])].sort((a,b)=>a-b);
 const points=[];for(const y of ys)for(const x of xs){const point={x,y};if(!obstacles.some(r=>inside(point,r)))points.push(point);}
 const origin=points.findIndex(n=>n.x===p.x&&n.y===p.y),target=points.findIndex(n=>n.x===q.x&&n.y===q.y);
 if(origin<0||target<0)return fallback();
 const neighbors=points.map((point,index)=>points.flatMap((other,j)=>j!==index&&(point.x===other.x||point.y===other.y)&&!obstacles.some(r=>crosses(point,other,r))?[j]:[]));
 const initial=origin*4+vectorDirection(v),cost=new Map([[initial,0]]),previous=new Map(),open=new Set([initial]);let found;
 while(open.size){let state;for(const item of open)if(state===undefined||cost.get(item)<cost.get(state))state=item;open.delete(state);const index=Math.floor(state/4),oldDirection=state%4;
  if(index===target&&oldDirection!==vectorDirection(u)){found=state;break;}
  for(const next of neighbors[index]){const d=direction(points[index],points[next]);if(d===(oldDirection+2)%4)continue;const key=next*4+d,value=cost.get(state)+Math.abs(points[next].x-points[index].x)+Math.abs(points[next].y-points[index].y)+(d===oldDirection?0:8);if(value<(cost.get(key)??Infinity)){cost.set(key,value);previous.set(key,state);open.add(key);}}
 }
 if(found===undefined)return fallback();
 const middle=[];for(let key=found;key!==undefined;key=previous.get(key))middle.push(points[Math.floor(key/4)]);
 return [start,...middle.reverse(),end].filter((point,i,all)=>!i||point.x!==all[i-1].x||point.y!==all[i-1].y);
}

const routeCache=new Map();
export function routeConnector(a,b,fromPort,toPort){
 const key=[a.x,a.y,a.w,a.h,b.x,b.y,b.w,b.h,fromPort,toPort].join(',');
 if(routeCache.has(key))return routeCache.get(key);
 const result=routeConnectorUncached(a,b,fromPort,toPort);if(routeCache.size>=1024)routeCache.delete(routeCache.keys().next().value);routeCache.set(key,result);return result;
}
