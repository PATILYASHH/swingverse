// PLACEHOLDER: made from a small made-up test map until the real Mumbai
// export is run through tools/island/mumbai.mjs, which rewrites this file.
// Marine Drive Run: made by tools/island/course.mjs from the OpenStreetMap
// extract (© OpenStreetMap contributors, ODbL). Regenerate it rather
// than edit it by hand. In the shape of routes/manhattan.js.
export const physics = '2.6'
export const version = 'mumbai-1-p2.6'
export const title = "Marine Drive Run"
// North on the race map, a direction on the ground (x, z).
export const north = [1,-0.0009]
// On the roof of the tallest building, at the frame's origin.
export const start = {x:0,y:82.8,z:0,r:16}
const S = 'sphere'
export const rings = [
  [-375.3,12.8,-701.8,13,S],
  [-125.3,32.8,-700.3,13,S],
  [124.7,12.8,-698.8,13,S],
  [374.7,32.8,-697.4,13,S],
  [624.7,12.8,-695.9,13,S],
  [874.7,32.8,-694.4,13,S],
  [1124.7,12.8,-692.9,13,S],
  [1374.7,32.8,-691.4,13,S],
  [1624.7,12.8,-689.9,13,S],
  [1874.7,32.8,-688.4,13,S],
  [2124.7,12.8,-686.9,13,S],
  [2374.7,32.8,-685.4,13,S]
]
export const legs = [["The Drop",0],["Marine Drive",11]].map(([name,end])=>({name,end}))
export const margin = 3
export const topSpeed = 200
export const pace = 150

const flat = (a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2])
const from = [start.x,start.y,start.z,start.r]
const before = i=>i ? rings[i-1] : from

export function facing(i) {
  const a = before(i), b = rings[i], c = rings[Math.min(rings.length-1,i+1)]
  let x = 0, z = 0
  for (const [p,q] of [[a,b],[b,c]]) {
    const d = flat(p,q)
    if (d) { x += (q[0]-p[0])/d; z += (q[2]-p[2])/d }
  }
  return Math.abs(x) > Math.abs(z) ? [Math.sign(x),0] : [0,Math.sign(z) || 1]
}

export const length = rings.reduce((sum,ring,i)=>sum+flat(before(i),ring),0)

export const fastest = rings.map((ring,i)=>
  Math.floor(100*Math.max(0,flat(before(i),ring)-ring[3]-before(i)[3]-2*margin)/topSpeed))
export const fastestRun = Math.floor(fastest.reduce((sum,leg)=>sum+leg,0)*topSpeed/pace)
// Par times: the fastest run's pace, then slower for a novice.
// Par windows scaled from the Manhattan race's (same units, same pace).
export const windows = {novice:[Math.round(fastestRun*.091),Math.round(fastestRun*.134)],expert:[Math.round(fastestRun*.0875),Math.round(fastestRun*.108)],ratio:.95}
