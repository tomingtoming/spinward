export type RoadKnot={point:[number,number];tangent:[number,number]}
/** Cubic Hermite centreline in surface metres. Derivatives own both the lane
 * offset and heading, so curves never get an unrelated interpolated normal. */
export function sampleRoadCurve(a:RoadKnot,b:RoadKnot,t:number,offset=0){
 // Written out without arrays: city planning samples this millions of times.
 const t2=t*t,t3=t2*t,h0=2*t3-3*t2+1,h1=t3-2*t2+t,h2=-2*t3+3*t2,h3=t3-t2
 const d0=6*t2-6*t,d1=3*t2-4*t+1,d2=-6*t2+6*t,d3=3*t2-2*t
 const p=a.point,q=a.tangent,r=b.point,s=b.tangent
 const px=0+p[0]*h0+q[0]*h1+r[0]*h2+s[0]*h3,py=0+p[1]*h0+q[1]*h1+r[1]*h2+s[1]*h3
 const ex=0+p[0]*d0+q[0]*d1+r[0]*d2+s[0]*d3,ey=0+p[1]*d0+q[1]*d1+r[1]*d2+s[1]*d3
 const length=Math.hypot(ex,ey)
 if(length<1e-8)throw Error('Road curve has a stationary tangent')
 const dx=ex/length,dy=ey/length
 return {x:px-dy*offset,y:py+dx*offset,heading:Math.atan2(dy,dx),normal:[-dy,dx] as const}
}
