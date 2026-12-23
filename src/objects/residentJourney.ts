import type {LifeCrossing} from './neighborhoodLife'
export type JourneyPoint={azimuth:number;axial:number;height:number}
const STROLL_METERS=8,PAVEMENT=.34
/** Across the zebra and a short way along the far pavement, then back again. */
export function planResidentJourney(radius:number,c:LifeCrossing){
 const reach=c.halfWidth+.75
 const side=Math.sign(c.axis==='tangent'?c.building.axial-c.axial:c.building.azimuth-c.azimuth)||1
 const kerb=(s:number):JourneyPoint=>({azimuth:c.azimuth+(c.axis==='axial'?s*reach/radius:0),axial:c.axial+(c.axis==='tangent'?s*reach:0),height:PAVEMENT})
 const along=(p:JourneyPoint,metres:number):JourneyPoint=>({...p,azimuth:p.azimuth+(c.axis==='tangent'?metres/radius:0),axial:p.axial+(c.axis==='axial'?metres:0)})
 const near=kerb(-side),far=kerb(side)
 return {points:[along(near,-STROLL_METERS),near,far,along(far,STROLL_METERS)],side}
}
export type ResidentJourney=ReturnType<typeof planResidentJourney>
/** Move on the unwrapped local surface, never through the cylinder interior. */
export function stepJourney(from:JourneyPoint,to:JourneyPoint,radius:number,distance:number){
 const x=Math.atan2(Math.sin(to.azimuth-from.azimuth),Math.cos(to.azimuth-from.azimuth))*radius,z=to.axial-from.axial,length=Math.hypot(x,z)
 const f=length>0?Math.min(1,Math.max(0,distance)/length):1
 return {point:{azimuth:from.azimuth+x*f/radius,axial:from.axial+z*f,height:from.height+(to.height-from.height)*f},heading:Math.atan2(x,z),arrived:f===1}
}
