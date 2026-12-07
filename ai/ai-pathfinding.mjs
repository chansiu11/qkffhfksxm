// Fictional game NPC navigation. Pure geometry, no rendering or network access.
function createNavigation(){
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
  function buildNavigation({mesh,seeds,bounds,spacing=.5,stepHeight=.29,maxNodes=18000}){
    if(!mesh||typeof mesh.surfaceBelow!=='function'||typeof mesh.move!=='function')throw Error('geometry adapter required');
    if(!Array.isArray(seeds)||!seeds.length||!seeds.every(finite))throw Error('valid seeds required');
    if(!bounds||![bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ].every(Number.isFinite)||bounds.minX>bounds.maxX||bounds.minZ>bounds.maxZ)throw Error('valid bounds required');
    if(!Number.isFinite(spacing)||spacing<.25||spacing>1||!Number.isFinite(stepHeight)||stepHeight<=0||stepHeight>.5||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>100000)throw Error('invalid navigation settings');
    const nodes=[],byKey=new Map(),queue=[];let truncated=false;
    const inside=(x,z)=>x>=bounds.minX&&x<=bounds.maxX&&z>=bounds.minZ&&z<=bounds.maxZ;
    function sample(x,z,referenceY){
      if(!inside(x,z))return null;
      const y=mesh.surfaceBelow(x,z,referenceY+stepHeight,referenceY-stepHeight-.06);
      if(!Number.isFinite(y))return null;
      const p={x,y:y+.035,z},hit=mesh.move(p,p,0);
      if(!hit||hit.wall||hit.ceiling||!finite(hit.position)||distance(p,hit.position)>.06)return null;
      return p;
    }
    function walk(a,b){
      let from=a;
      const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.15));
      for(let i=1;i<=steps;i++){
        const p=sample(a.x+(b.x-a.x)*i/steps,a.z+(b.z-a.z)*i/steps,from.y-.035);
        if(!p||Math.abs(p.y-from.y)>stepHeight+.005)return false;
        const hit=mesh.move(from,p,stepHeight);
        if(!hit||hit.wall||hit.ceiling||!finite(hit.position)||distance(hit.position,p)>.08)return false;
        from=p;
      }
      return distance(from,b)<.08;
    }
    function add(ix,iz,p){
      const key=ix+','+iz+','+Math.round(p.y*20);
      if(byKey.has(key))return byKey.get(key);
      if(nodes.length>=maxNodes){truncated=true;return null;}
      const n={id:nodes.length,ix,iz,x:p.x,y:p.y,z:p.z,edges:[]};
      nodes.push(n);byKey.set(key,n);queue.push(n);return n;
    }
    for(const seed of seeds){
      const ix=Math.round(seed.x/spacing),iz=Math.round(seed.z/spacing);
      const p=sample(ix*spacing,iz*spacing,seed.y-.035);
      if(p&&walk(seed,p))add(ix,iz,p);
    }
    for(let cursor=0;cursor<queue.length;cursor++){
      const n=queue[cursor];
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const ix=n.ix+dx,iz=n.iz+dz;
        const p=sample(ix*spacing,iz*spacing,n.y-.035);
        if(!p||!walk(n,p))continue;
        const other=add(ix,iz,p);
        if(other)n.edges.push({to:other.id,cost:distance(n,other)});
      }
    }
    return {version:1,spacing,truncated,nodes:nodes.map(({id,x,y,z,edges})=>({id,x,y,z,edges}))};
  }
  function findPath(graph,startId,goalId,{maxVisited=12000}={}){
    const nodes=graph.nodes;
    if(!nodes[startId]||!nodes[goalId])return null;
    const costs=new Map([[startId,0]]),previous=new Map(),closed=new Set(),heap=[];
    const push=(item)=>{let i=heap.length;heap.push(item);while(i){const p=(i-1)>>1;if(heap[p][0]<=item[0])break;heap[i]=heap[p];i=p;}heap[i]=item;};
    const pop=()=>{const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1][0]<heap[j][0])j++;if(heap[j][0]>=last[0])break;heap[i]=heap[j];i=j;}heap[i]=last;}return first;};
    push([distance(nodes[startId],nodes[goalId]),startId]);
    while(heap.length&&closed.size<maxVisited){
      const [,id]=pop();if(closed.has(id))continue;
      if(id===goalId){const path=[id];while(previous.has(path[0]))path.unshift(previous.get(path[0]));return path.map(i=>({x:nodes[i].x,y:nodes[i].y,z:nodes[i].z}));}
      closed.add(id);
      for(const edge of nodes[id].edges){
        if(closed.has(edge.to))continue;
        const cost=costs.get(id)+edge.cost;
        if(cost>=(costs.get(edge.to)??Infinity))continue;
        costs.set(edge.to,cost);previous.set(edge.to,id);push([cost+distance(nodes[edge.to],nodes[goalId]),edge.to]);
      }
    }
    return null;
  }
  return {buildNavigation,findPath};
}
const {buildNavigation,findPath}=createNavigation();
export {buildNavigation,findPath};
