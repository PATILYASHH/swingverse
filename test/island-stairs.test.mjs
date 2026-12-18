import test from 'node:test'
import assert from 'node:assert/strict'
import {createMotor} from '../src/game/motor.js'
import {lay,site,length,LANE,SPINE,LAND,SLOPE} from '../src/island/stairs.js'
import {frame} from '../src/island/facade/massing.js'
import {inside} from '../src/island/polygon.js'

const quiet = {quad() {},grow() {},points() { return 0 },tri() {}}

// Walks a stair laid on a building's side wall from the street to the roof.
function climb(H) {
  const shapes = [{x:0,y:-1,z:0,w:200,h:2,d:200,grip:true},{x:-10,y:H/2,z:0,w:20,h:H,d:60,grip:true}]
  const laid = []
  lay({layer:quiet,shade:null,shapes:laid,box() {}},{x:0,z:0},[0,-1],[1,0],0,H)
  for (const s of laid) shapes.push(s.slope ? {...s,tag:'step',grip:false,roof:false} : {...s,grip:true})
  const flights = Math.max(2,Math.ceil(H/1.75)), run = H/flights/SLOPE
  const P = (a,o) => [o,-a], outer = LANE+SPINE+LANE/2, inner = LANE/2
  const way = [P(-2,outer),P(LAND-.2,outer)]
  for (let i = 0; i < flights; i++) {
    const far = i%2 === 0, a = far ? LAND+run+LAND/2 : LAND/2
    way.push(P(a,far ? outer : inner))
    if (i < flights-1) way.push(P(a,far ? inner : outer))
  }
  way.push(P(LAND/2,-4))
  const motor = createMotor({shapes,edges:[['x',-4e3,1],['x',4e3,-1],['z',-4e3,1],['z',4e3,-1]]})
  motor.reset([outer,.05,2],Math.PI)
  let k = 0
  for (let i = 0; i < 60*120 && k < way.length; i++) {
    const p = motor.position, [tx,tz] = way[k], dx = tx-p.x, dz = tz-p.z, d = Math.hypot(dx,dz)
    if (d < .3) { k++; continue }
    motor.step(i/60,1/60,{x:dx/d,y:-dz/d,run:false,walk:false,grip:false,jump:false,jumpDown:false,dive:false},0,0)
  }
  return {k,of:way.length,p:motor.position}
}

for (const H of [6,12.5,24]) test(`a ${H} m stair walks from the street onto the roof`,() => {
  const {k,of,p} = climb(H)
  assert.equal(k,of,'every turn reached')
  assert.ok(Math.abs(p.y-H) < .15,`on the roof at ${p.y}`)
  assert.ok(p.x < -1,'stepped off onto the roof')
})

test('a stair takes the side with open ground in front of it',() => {
  // A 20 x 12 block, with a neighbour hard against its south side.
  const ring = [0,0,20,0,20,12,0,12], other = [0,-8,20,-8,20,-.5,0,-.5]
  const clear = (x,z) => !inside([ring],x,z) && !inside([other],x,z)
  const spot = site(frame(ring),[ring],length(9),clear,() => 5)
  assert.ok(spot,'a side found')
  // Its front is open and its back is the wall.
  const front = [spot.at.x+spot.n[0]*1.5,spot.at.z+spot.n[1]*1.5]
  assert.ok(clear(...front))
  assert.ok(inside([ring],spot.at.x-spot.n[0]*.5,spot.at.z-spot.n[1]*.5))
  assert.ok(spot.n[1] >= 0 || Math.abs(spot.n[0]) > .9,'not facing the neighbour')
})
