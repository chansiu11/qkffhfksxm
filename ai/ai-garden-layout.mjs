// Spread neutral mannequins across a standalone garden, without crowding.
export function spreadGardenStarts(nodes,count,minSpacing=1.2){
 if(!Array.isArray(nodes)||!Number.isInteger(count)||count<1||count>12||!Number.isFinite(minSpacing)||minSpacing<=0)throw Error('invalid garden layout');
 const pool=nodes.filter(p=>p&&[p.x,p.y,p.z].every(Number.isFinite));if(!pool.length)return [];
 const cx=pool.reduce((a,p)=>a+p.x,0)/pool.length,cz=pool.reduce((a,p)=>a+p.z,0)/pool.length;
 const selected=[];const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 let first=pool.reduce((a,b)=>Math.hypot(b.x-cx,b.z-cz)<Math.hypot(a.x-cx,a.z-cz)?b:a);
 selected.push(first);
 while(selected.length<count){let best=null,score=-1;for(const p of pool){const v=Math.min(...selected.map(q=>d(p,q)));if(v>score){score=v;best=p;}}if(score<minSpacing||!best)break;selected.push(best);}
 return selected.map(({x,y,z})=>({x,y,z}));
}
