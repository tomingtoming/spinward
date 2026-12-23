import {test,expect} from 'bun:test'
import {planCity} from './cityLayout'
import {planLifeCrossing} from './neighborhoodLife'
import {planResidentJourney,stepJourney} from './residentJourney'
import {planNeighborhoodTurn,sampleNeighborhoodTurn,TURN_APPROACH,TURN_ARC,junctionMajorBusy} from './neighborhoodTurn'
for(const maxBuildings of [64000,16000])test(`the crossing resident walks from pavement to pavement and joins a real junction (${maxBuildings})`,()=>{
 const radius=3200,p=planCity({radius,length:40000,maxBuildings}),c=planLifeCrossing(p,radius)!,j=planResidentJourney(radius,c)
 const off=(q:{azimuth:number;axial:number})=>c.axis==='tangent'?q.axial-c.axial:(q.azimuth-c.azimuth)*radius
 expect(j.points).toHaveLength(4)
 // Both strolls stay beside the road; only the middle leg is on it.
 for(const [n,side] of [[0,-1],[1,-1],[2,1],[3,1]] as const)expect(off(j.points[n])*side*j.side).toBeCloseTo(c.halfWidth+.75,3)
 for(let n=0;n<4;n++)for(const b of p.buildings){
  const x=Math.abs(j.points[n].azimuth-b.azimuth)*radius,z=Math.abs(j.points[n].axial-b.axial)
  expect(x<b.width/2+.2&&z<b.depth/2+.2).toBe(false)
 }
 const turn=planNeighborhoodTurn(p,radius,c)!
 expect(turn).not.toBeNull()
 const a=sampleNeighborhoodTurn(turn,TURN_APPROACH-.001),b=sampleNeighborhoodTurn(turn,TURN_APPROACH+.001)
 expect(Math.hypot((a.azimuth-b.azimuth)*radius,a.axial-b.axial)).toBeLessThan(.003)
 const exit=sampleNeighborhoodTurn(turn,TURN_APPROACH+TURN_ARC)
 expect(exit.heading).toBeCloseTo(-Math.PI/2)
 expect(exit.axial).toBeCloseTo(c.axial-1.5)
 expect(junctionMajorBusy(turn,[{azimuth:turn.azimuth,axial:turn.axial+15,speed:6,height:.2}])).toBe(true)
 expect(junctionMajorBusy(turn,[{azimuth:turn.azimuth,axial:turn.axial+15,speed:6,height:10}])).toBe(false)
})
test('journey steps across the angular seam without taking a lap',()=>{
 const s=stepJourney({azimuth:Math.PI-.001,axial:0,height:.2},{azimuth:-Math.PI+.001,axial:0,height:.3},3200,1)
 expect(s.point.azimuth).toBeCloseTo(Math.PI-.001+1/3200)
 expect(s.arrived).toBe(false)
})

test('turn remains stopped at the priority line until the major road clears',async()=>{
 const {turnYieldGap}=await import('./neighborhoodTurn'),{advanceTraffic}=await import('./trafficMotion')
 let state={progress:85,speed:6}
 for(let n=0;n<600;n++)state=advanceTraffic(state,.016,6,turnYieldGap(state.progress,true))
 expect(state.progress).toBeCloseTo(TURN_APPROACH,5);expect(state.speed).toBe(0)
 for(let n=0;n<120;n++)state=advanceTraffic(state,.016,6,turnYieldGap(state.progress,false))
 expect(state.progress).toBeGreaterThan(TURN_APPROACH+2)
})
