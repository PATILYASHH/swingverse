// A city's race from an OpenStreetMap extract (osm.mjs): the run starts on
// the roof of the origin tower (the tallest building, at the frame's
// origin) and follows one named road, a sphere about every 250 metres,
// hung at swinging height over the road.
//
//   ISLAND_DATA=/path/to/extract node tools/island/course.mjs \
//     --index data/mumbai/index.json --out src/game/routes/mumbai.js \
//     [--street "Netaji Subhash Chandra Bose Road"] [--title "Marine Drive Run"]
//
// With no --street, the longest named trunk or primary road in the
// extract. Writes a module in the shape of routes/manhattan.js.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {frame} from './project.mjs'

const arg = (name,fallback) => { const i = process.argv.indexOf('--'+name); return i > 0 ? process.argv[i+1] : fallback }
const root = process.env.ISLAND_DATA
if (!root) { console.log('Usage: ISLAND_DATA=<folder> node tools/island/course.mjs --index <index.json> --out <module.js>'); process.exit(1) }
const index = JSON.parse(readFileSync(arg('index'),'utf8'))
const out = arg('out')
const city = arg('city','mumbai')
const STREET = -19.2, SPACING = 250, LOW = 32, HIGH = 52

const {origin,bearing,shift} = index.frame
const project = frame(origin[0],origin[1],bearing*Math.PI/180,shift)
const streets = JSON.parse(readFileSync(join(root,'raw','streets.geojson'),'utf8')).features

// Each named road's pieces, projected, and its length.
const roads = new Map()
for (const f of streets) {
  const name = f.properties.full_street_name
  if (!name) continue
  const kind = f.properties.highway
  for (const line of f.geometry.coordinates) {
    const pts = line.map(([lon,lat]) => project(lon,lat))
    const r = roads.get(name) ?? {name,kinds:new Set(),pieces:[],length:0}
    r.kinds.add(kind)
    r.pieces.push(pts)
    for (let i = 1; i < pts.length; i++) r.length += Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
    roads.set(name,r)
  }
}
const wanted = arg('street')
const big = r => r.kinds.has('trunk') || r.kinds.has('primary')
const road = wanted ? roads.get(wanted.toUpperCase())
  : [...roads.values()].filter(big).sort((a,b) => b.length-a.length)[0] ?? [...roads.values()].sort((a,b) => b.length-a.length)[0]
if (!road) throw new Error(wanted ? 'No road named '+wanted+' in the extract' : 'No named road in the extract')

// Join the pieces into one line, end to end, greedily from the piece
// nearest the start tower.
const d = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1])
const left = road.pieces.slice()
left.sort((a,b) => Math.min(d(a[0],[0,0]),d(a.at(-1),[0,0]))-Math.min(d(b[0],[0,0]),d(b.at(-1),[0,0])))
let line = left.shift()
if (d(line.at(-1),[0,0]) < d(line[0],[0,0])) line.reverse()
while (left.length) {
  let best = -1, flip = false, gap = 60
  left.forEach((p,i) => {
    if (d(line.at(-1),p[0]) < gap) { gap = d(line.at(-1),p[0]); best = i; flip = false }
    if (d(line.at(-1),p.at(-1)) < gap) { gap = d(line.at(-1),p.at(-1)); best = i; flip = true }
  })
  if (best < 0) break
  const p = left.splice(best,1)[0]
  line = line.concat(flip ? p.reverse() : p)
}

// Spheres along it.
const rings = []
let carry = SPACING*.6
for (let i = 1; i < line.length; i++) {
  const a = line[i-1], b = line[i], len = d(a,b)
  let at = carry
  while (at <= len) {
    const t = at/len, y = rings.length%2 ? HIGH : LOW
    rings.push([+(a[0]+(b[0]-a[0])*t).toFixed(1),+(STREET+y).toFixed(1),+(a[1]+(b[1]-a[1])*t).toFixed(1),13])
    at += SPACING
  }
  carry = at-len
}
if (rings.length < 3) throw new Error(road.name+' is too short for a race ('+rings.length+' spheres)')
const top = STREET+index.origin.height+1.5
const titleCase = s => s.toLowerCase().replace(/\b\w/g,c => c.toUpperCase())
const title = arg('title',titleCase(road.name)+' Run')
const legs = [['The Drop',0],[titleCase(road.name),rings.length-1]]
const n = (bearing*Math.PI/180)

const text = `// ${title}: made by tools/island/course.mjs from the OpenStreetMap
// extract (© OpenStreetMap contributors, ODbL). Regenerate it rather
// than edit it by hand. In the shape of routes/manhattan.js.
export const physics = '2.6'
export const version = '${city}-1-p2.6'
export const title = ${JSON.stringify(title)}
// North on the race map, a direction on the ground (x, z).
export const north = [${(+Math.cos(n).toFixed(4))},${(+(-Math.sin(n)).toFixed(4))}]
// On the roof of the tallest building, at the frame's origin.
export const start = {x:0,y:${top.toFixed(1)},z:0,r:16}
const S = 'sphere'
export const rings = [
${rings.map(r => '  ['+r.join(',')+',S]').join(',\n')}
]
export const legs = ${JSON.stringify(legs)}.map(([name,end])=>({name,end}))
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
`
writeFileSync(out,text)
console.log(title+':',rings.length,'spheres over',Math.round(rings.reduce((s,r,i) => s+(i ? Math.hypot(r[0]-rings[i-1][0],r[2]-rings[i-1][2]) : 0),0)),'m along',road.name)
