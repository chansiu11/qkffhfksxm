// Personal space for neutral mannequins in the standalone garden preview.
const valid=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
export function personalSpaceMesh(mesh,neighbors=[],distance=.76){
 const points=neighbors.filter(valid);
 return {
  surfaceBelow:(...args)=>mesh.surfaceBelow(...args),
  move(a,b,step){
   const hit=mesh.move(a,b,step);
   if(!hit||hit.wall||hit.ceiling||!valid(hit.position))return hit;
   const p=hit.position,dx=p.x-a.x,dz=p.z-a.z,l=dx*dx+dz*dz;
   if(l<1e-12)return hit;
   for(const n of points){
    if(Math.abs(n.y-a.y)>1.4&&Math.abs(n.y-p.y)>1.4)continue;
    const before=Math.hypot(a.x-n.x,a.z-n.z),after=Math.hypot(p.x-n.x,p.z-n.z);
    const t=Math.max(0,Math.min(1,((n.x-a.x)*dx+(n.z-a.z)*dz)/l));
    const closest=Math.hypot(a.x+t*dx-n.x,a.z+t*dz-n.z);
    // An initially overlapping pair may separate, but may not move closer.
    if(before<distance&&after>before&&closest>=before-1e-7)continue;
    if(closest<distance-1e-7)return {position:{...a},wall:true,personalSpace:true};
   }
   return hit;
  }
 };
}
