// An outside stair up the side of a building, so a runner with no rope
// can reach the roof on foot: a concrete dog-leg of two lanes, flights
// rising half a storey each and turning on a landing at either end, with
// a spine wall between the lanes and a parapet round the outside. The
// last landing is level with the roof beside it.
//
// The stair is laid out in its own frame: a runs along the wall from the
// stair's start, o runs out from the wall face. The building's walls are
// at o < 0.
import {inside} from './polygon.js'

export const LANE = 1.2, SPINE = .2, LAND = 1.3, SLOPE = .68, THICK = .3, RAIL = 1, CURB = .12
// The whole width out from the wall, parapet included.
export const DEPTH = 2*LANE+SPINE+CURB
// How high one flight climbs at most.
const FLIGHT = 1.75
// The stair's plan length for a climb of h.
export function length(h) {
  const n = Math.max(2,Math.ceil(h/FLIGHT))
  return 2*LAND+h/n/SLOPE
}

const CONCRETE = {color:[.66,.63,.58],kind:'stone',ao:.92}
const TREAD = {color:[.72,.69,.64],kind:'stone'}
const SHADE = {color:[.5,.48,.45],kind:'stone',ao:.85}
const PARAPET = {color:[.78,.74,.66],kind:'paint'}

// A quad facing toward normal, whatever order its corners come in.
function face(layer,p,q,r,s,normal,style) {
  const ex = q[0]-p[0], ey = q[1]-p[1], ez = q[2]-p[2]
  const fx = s[0]-p[0], fy = s[1]-p[1], fz = s[2]-p[2]
  // The layer's quads face (s-p)x(q-p).
  const nx = fy*ez-fz*ey, ny = fz*ex-fx*ez, nz = fx*ey-fy*ex
  if (nx*normal[0]+ny*normal[1]+nz*normal[2] >= 0) layer.quad(p,q,r,s,normal,style)
  else layer.quad(p,s,r,q,normal,style)
}

// Lays the stair. at: {x,z} of its start on the wall face; e: unit
// direction along the wall; n: unit direction out from it. y0 the street,
// y1 the roof. box(layer,x,y,z,w,h,d,yaw,style) draws a box from y up;
// shapes take the collision boxes and ramps ({...,slope}, rising along
// their local +z).
export function lay({layer,shade,shapes,box},at,e,n,y0,y1) {
  const h = y1-y0, flights = Math.max(2,Math.ceil(h/FLIGHT)), rise = h/flights, run = rise/SLOPE
  const total = 2*LAND+run, wide = 2*LANE+SPINE
  const P = (a,o,y) => [at.x+a*e[0]+o*n[0],y,at.z+a*e[1]+o*n[1]]
  const yaw = Math.atan2(e[0],e[1])
  const up = [0,1,0], down = [0,-1,0], out = [n[0],0,n[1]], back = [-n[0],0,-n[1]]
  const along = [e[0],0,e[1]], against = [-e[0],0,-e[1]]
  // A box in the stair's frame, a0..a1 along, o0..o1 out, yb..yt up.
  const block = (a0,a1,o0,o1,yb,yt,style,collide = true) => {
    const [x,,z] = P((a0+a1)/2,(o0+o1)/2,0)
    box(layer,x,yb,z,o1-o0,yt-yb,a1-a0,yaw,style)
    shade?.box(x,(yb+yt)/2,z,o1-o0,yt-yb,a1-a0,yaw)
    if (collide) shapes.push({x,y:(yb+yt)/2,z,w:o1-o0,h:yt-yb,d:a1-a0,yaw})
  }
  // A ramp collider over a0..a1 (rising toward a1 when dir is 1) whose
  // top runs from ya to yb.
  const ramp = (a0,a1,o0,o1,ya,yb,thick,dir) => {
    const [x,,z] = P((a0+a1)/2,(o0+o1)/2,0)
    shapes.push({x,y:(ya+yb)/2-thick/2,z,w:o1-o0,h:thick,d:a1-a0,yaw:dir > 0 ? yaw : yaw+Math.PI,slope:(yb-ya)/(a1-a0)})
  }
  const lanes = [[0,LANE],[LANE+SPINE,wide]]
  const steps = Math.max(4,Math.round(rise/.2)), sr = rise/steps, tr = run/steps
  for (let i = 0; i < flights; i++) {
    // Even flights climb the outer lane toward the far end, odd ones the
    // inner lane back.
    const outer = i%2 === 0, [o0,o1] = lanes[outer ? 1 : 0]
    const dir = outer ? 1 : -1, a0 = outer ? LAND : LAND+run
    const yb = y0+i*rise
    for (let j = 0; j < steps; j++) {
      const s0 = a0+dir*j*tr, s1 = a0+dir*(j+1)*tr, yt = yb+(j+1)*sr
      face(layer,P(s0,o0,yt),P(s1,o0,yt),P(s1,o1,yt),P(s0,o1,yt),up,j%2 ? TREAD : CONCRETE)
      face(layer,P(s0,o0,yt-sr),P(s0,o1,yt-sr),P(s0,o1,yt),P(s0,o0,yt),dir > 0 ? against : along,SHADE)
    }
    // The flight's soffit.
    const a1 = a0+dir*run
    if (i) face(layer,P(a0,o0,yb-THICK),P(a1,o0,yb+rise-THICK),P(a1,o1,yb+rise-THICK),P(a0,o1,yb-THICK),down,SHADE)
    const lo = Math.min(a0,a1), hi = Math.max(a0,a1)
    // Its top as a ramp a little above the nosings' line, so a foot
    // meets each tread about where it is drawn.
    const lift = sr*.4
    ramp(lo,hi,o0,o1,(dir > 0 ? yb : yb+rise)+lift,(dir > 0 ? yb+rise : yb)+lift,THICK,1)
    if (outer) {
      // The parapet down the outside of an outer flight.
      const p0 = wide, p1 = wide+CURB
      for (const [o,normal] of [[p0,back],[p1,out]])
        face(layer,P(a0,o,yb-THICK),P(a1,o,yb+rise-THICK),P(a1,o,yb+rise+RAIL),P(a0,o,yb+RAIL),normal,PARAPET)
      face(layer,P(a0,p0,yb+RAIL),P(a1,p0,yb+rise+RAIL),P(a1,p1,yb+rise+RAIL),P(a0,p1,yb+RAIL),up,PARAPET)
      ramp(lo,hi,p0,p1,yb+RAIL,yb+rise+RAIL,RAIL+THICK,1)
    }
    // The landing it arrives on, at the far end for an outer flight.
    const yl = yb+rise
    const [l0,l1] = outer ? [LAND+run,total] : [0,LAND]
    if (i === 0) {
      // The first landing stands on a plinth, and the inner lane is
      // walled in under the flight above it.
      block(l0,l1,0,wide,y0,yl,CONCRETE)
      block(LAND,LAND+run,0,LANE,y0,y0+rise-THICK-.05,SHADE)
    } else block(l0,l1,0,wide,yl-THICK,yl,CONCRETE)
    // Its parapet: along the outside and across its end.
    const end = outer ? total : 0
    block(l0,l1,wide,wide+CURB,yl-THICK,yl+RAIL,PARAPET)
    block(Math.min(end,end-dir*CURB),Math.max(end,end-dir*CURB),0,wide+CURB,yl,yl+RAIL,PARAPET)
  }
  // The spine between the lanes, up to the roof.
  block(LAND,LAND+run,LANE,LANE+SPINE,y0,y1,CONCRETE)
  // At the top a rail across the lane the last flight left open, over
  // the flight a storey down.
  const last = (flights-1)%2 === 0, free = last ? lanes[0] : lanes[1]
  const edge = last ? LAND+run : LAND
  block(edge-CURB/2,edge+CURB/2,free[0],free[1],y1,y1+RAIL,PARAPET)
  return {total,wide:wide+CURB}
}

// Where on a building's footprint a stair fits: a side of its frame
// (facade/massing.js frame) long enough, with the footprint behind it and
// open ground in front. clear(x,z) says a point is outside every other
// footprint, on the tile and off the roadway; kerb(x,z) is the distance to
// the roadway, to prefer the side away from the street. Returns
// {at:{x,z},e,n} or null.
export function site(f,rings,need,clear,kerb) {
  const {u0,u1,v0,v1,toWorld} = f
  const o = toWorld(0,0), U = toWorld(1,0), V = toWorld(0,1)
  const ux = U[0]-o[0], uz = U[1]-o[1], vx = V[0]-o[0], vz = V[1]-o[1]
  const sides = [
    {e:[ux,uz],n:[-vx,-vz],from:u0,to:u1,at:a => toWorld(a,v0)},
    {e:[-ux,-uz],n:[vx,vz],from:-u1,to:-u0,at:a => toWorld(-a,v1)},
    {e:[-vx,-vz],n:[-ux,-uz],from:-v1,to:-v0,at:a => toWorld(u0,-a)},
    {e:[vx,vz],n:[ux,uz],from:v0,to:v1,at:a => toWorld(u1,a)}
  ]
  let best = null, score = -Infinity
  for (const s of sides) {
    const span = s.to-s.from
    if (span < need+1) continue
    // Toward either end of the side, then its middle.
    for (const start of [s.from+.5,s.to-.5-need,s.from+(span-need)/2]) {
      const [x,z] = s.at(start)
      const P = (a,b) => [x+a*s.e[0]+b*s.n[0],z+a*s.e[1]+b*s.n[1]]
      let ok = true
      // The wall behind it.
      for (const a of [.4,need/2,need-.4]) if (!inside(rings,...P(a,-.5))) { ok = false; break }
      if (!ok) continue
      // Open ground in front, and a little beyond, to walk in.
      for (const a of [0,need/2,need]) for (const b of [.3,DEPTH/2,DEPTH+.6]) if (!clear(...P(a,b))) { ok = false; break }
      if (!ok || !clear(...P(-1,.6))) continue
      const k = Math.min(8,kerb(...P(need/2,DEPTH+.6)))
      if (k > score) { score = k; best = {at:{x,z},e:s.e,n:s.n} }
      break
    }
  }
  return best
}
