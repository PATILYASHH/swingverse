// Turn an OpenStreetMap extract (an .osm XML file, as openstreetmap.org's
// Export page or the Overpass API "map" call gives it) into the same raw
// GeoJSON files fetch.mjs writes for New York, so build.mjs, centreline.mjs
// and plan.mjs can make a city's tiles from it.
//
//   ISLAND_DATA=/path/to/folder node tools/island/osm.mjs map.osm [--city mumbai]
//
// Writes $ISLAND_DATA/raw/{buildings,lots,shore,parks,streets}.geojson and
// sources.json. The properties copy the New York datasets' names and units
// (heights in feet, a tax lot per building), filled from OpenStreetMap's
// tags: height or building:levels, building=, start_date, highway=, lanes,
// oneway, name, leisure= and landuse=. Where a building has neither a
// height nor levels, its floors are estimated from its footprint and kind,
// and its lot is marked estimated.
//
// The land is made from the natural=coastline ways in the extract: OSM
// draws them with the land on their left, so each run is closed round the
// extract's box anticlockwise to the next run that enters it.
//
// OpenStreetMap data is (c) OpenStreetMap contributors, under the Open
// Database License (ODbL 1.0): https://www.openstreetmap.org/copyright
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,basename} from 'node:path'

const root = process.env.ISLAND_DATA
const file = process.argv.slice(2).find(a => !a.startsWith('--'))
if (!root || !file || process.argv.includes('--help')) {
  console.log('Usage: ISLAND_DATA=<folder> node tools/island/osm.mjs <extract.osm>\n'+
    'Writes the raw GeoJSON build.mjs reads, from an OpenStreetMap extract.')
  process.exit(root && file ? 0 : 1)
}
const FT = .3048
const xml = readFileSync(file,'utf8')

// 1. Read nodes, ways and relations. The files are flat and regular, so a
// pattern per element is enough; attribute values are XML-escaped.
const unescape = s => s.replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
const attrs = text => Object.fromEntries([...text.matchAll(/(\w[\w:]*)="([^"]*)"/g)].map(m => [m[1],unescape(m[2])]))
const tagsOf = body => Object.fromEntries([...body.matchAll(/<tag\s+k="([^"]*)"\s+v="([^"]*)"\s*\/>/g)].map(m => [unescape(m[1]),unescape(m[2])]))

const nodes = new Map()
for (const m of xml.matchAll(/<node\s([^>]*?)(\/>|>([\s\S]*?)<\/node>)/g)) {
  const a = attrs(m[1])
  if (a.visible === 'false') continue
  nodes.set(a.id,[Number(a.lon),Number(a.lat)])
}
const ways = new Map()
for (const m of xml.matchAll(/<way\s([^>]*?)>([\s\S]*?)<\/way>/g)) {
  const a = attrs(m[1])
  if (a.visible === 'false') continue
  ways.set(a.id,{id:a.id,refs:[...m[2].matchAll(/<nd\s+ref="(\d+)"/g)].map(r => r[1]),tags:tagsOf(m[2])})
}
const relations = []
for (const m of xml.matchAll(/<relation\s([^>]*?)>([\s\S]*?)<\/relation>/g)) {
  const a = attrs(m[1])
  if (a.visible === 'false') continue
  relations.push({id:a.id,tags:tagsOf(m[2]),
    members:[...m[2].matchAll(/<member\s([^>]*?)\/>/g)].map(x => attrs(x[1]))})
}
const boundsMatch = /<bounds\s([^>]*?)\/>/.exec(xml)
const coords = refs => refs.map(r => nodes.get(r)).filter(Boolean)
let box
if (boundsMatch) {
  const b = attrs(boundsMatch[1])
  box = [Number(b.minlon),Number(b.minlat),Number(b.maxlon),Number(b.maxlat)]
} else {
  box = [Infinity,Infinity,-Infinity,-Infinity]
  for (const [lon,lat] of nodes.values()) box = [Math.min(box[0],lon),Math.min(box[1],lat),Math.max(box[2],lon),Math.max(box[3],lat)]
}
console.log('read',nodes.size,'nodes',ways.size,'ways',relations.length,'relations; box',box.map(v => v.toFixed(4)).join(','))

// Rings from a list of member ways, joined end to end.
function joinRings(list) {
  const lines = list.map(w => w.refs.slice()).filter(r => r.length > 1)
  const rings = []
  while (lines.length) {
    let ring = lines.shift()
    let grown = true
    while (ring[0] !== ring.at(-1) && grown) {
      grown = false
      for (let k = 0; k < lines.length; k++) {
        const l = lines[k]
        if (l[0] === ring.at(-1)) ring = ring.concat(l.slice(1))
        else if (l.at(-1) === ring.at(-1)) ring = ring.concat(l.slice(0,-1).reverse())
        else if (l.at(-1) === ring[0]) ring = l.concat(ring.slice(1))
        else if (l[0] === ring[0]) ring = l.slice().reverse().concat(ring.slice(1))
        else continue
        lines.splice(k,1)
        grown = true
        break
      }
    }
    if (ring[0] === ring.at(-1) && ring.length >= 4) rings.push(coords(ring))
  }
  return rings.filter(r => r.length >= 4)
}
const closed = w => w.refs.length >= 4 && w.refs[0] === w.refs.at(-1)
const signed = r => { let s = 0; for (let i = 0, j = r.length-1; i < r.length; j = i++) s += (r[j][0]-r[i][0])*(r[j][1]+r[i][1]); return s/2 }
const ccw = r => signed(r) > 0 ? r : r.slice().reverse()
const cw = r => signed(r) < 0 ? r : r.slice().reverse()
const inRing = (r,[x,y]) => {
  let c = false
  for (let i = 0, j = r.length-1; i < r.length; j = i++)
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0]-r[i][0])*(y-r[i][1])/(r[j][1]-r[i][1])+r[i][0]) c = !c
  return c
}

// Areas: closed ways and multipolygon relations, as GeoJSON polygons (outer
// anticlockwise, holes clockwise), with the tags that make them.
function areas(test) {
  const out = []
  const inRelation = new Set()
  for (const r of relations) {
    if (r.tags.type !== 'multipolygon') continue
    const members = r.members.filter(m => m.type === 'way' && ways.has(m.ref))
    // An old-style multipolygon keeps its tags on the outer way.
    const outerWays = members.filter(m => m.role !== 'inner').map(m => ways.get(m.ref))
    const tags = Object.keys(r.tags).length > 1 ? r.tags : outerWays[0]?.tags ?? {}
    if (!test(tags)) continue
    const outers = joinRings(outerWays).map(ccw)
    const inners = joinRings(members.filter(m => m.role === 'inner').map(m => ways.get(m.ref))).map(cw)
    const polygons = outers.map(o => [o])
    for (const h of inners) polygons.find(p => inRing(p[0],h[0]))?.push(h)
    if (polygons.length) out.push({id:'r'+r.id,num:9e9+Number(r.id),tags,polygons})
    for (const m of members) inRelation.add(m.ref)
  }
  for (const w of ways.values()) {
    if (!closed(w) || !test(w.tags) || inRelation.has(w.id) && !w.tags.building) continue
    const ring = coords(w.refs)
    if (ring.length < 4) continue
    out.push({id:'w'+w.id,num:Number(w.id),tags:w.tags,polygons:[[ccw(ring)]]})
  }
  return out
}

// 2. Buildings and their lots.
const num = v => { const m = /-?\d+(\.\d+)?/.exec(String(v ?? '').replace(',','.')); return m ? Number(m[0]) : NaN }
const year = v => { const m = /(1[6-9]|20)\d\d/.exec(String(v ?? '')); return m ? Number(m[0]) : 0 }
// PLUTO's building class letters, the closest to each building= value
// (classify.js and the facades read the first letter).
const classes = {
  apartments:'D',residential:'C',house:'A',detached:'A',semidetached_house:'B',terrace:'C',dormitory:'C',
  commercial:'O',office:'O',retail:'K',supermarket:'K',kiosk:'K',hotel:'H',
  industrial:'F',warehouse:'E',manufacture:'F',garage:'G',garages:'G',parking:'G',
  hospital:'I',clinic:'I',school:'W',college:'W',university:'W',kindergarten:'W',
  church:'M',cathedral:'M',chapel:'M',temple:'M',mosque:'M',synagogue:'M',religious:'M',shrine:'M',
  government:'Y',public:'Y',civic:'Y',fire_station:'Y',police:'Y',courthouse:'Y',
  train_station:'U',transportation:'U',service:'U',
  stadium:'Q',sports_hall:'Q',grandstand:'Q',pavilion:'Q',museum:'P',theatre:'P',cinema:'J',
  construction:'V',ruins:'V',roof:'Z',
}
const landuses = {F:6,E:6,O:5,K:5,H:5,U:7,G:10,Y:8,W:8,I:8,M:8,P:8,Q:9}
// Floors estimated where OpenStreetMap has neither a height nor levels: by
// kind and footprint, kept steady for each building by its id.
function guessFloors(kind,area,id) {
  const r = ((Number(String(id).replace(/\D/g,''))*2654435761)>>>0)/4294967296
  if (/house|detached|garage|shed|hut|kiosk|roof|service|toilets/.test(kind)) return 1+Math.floor(r*2)
  if (/church|temple|mosque|religious|train_station|stadium|grandstand/.test(kind)) return 2
  if (area < 120) return 2+Math.floor(r*2)
  if (area < 400) return 3+Math.floor(r*3)
  if (area < 1500) return 4+Math.floor(r*3)
  return 5+Math.floor(r*4)
}
const metric = ring => {
  const lat0 = ring[0][1]*Math.PI/180, kx = 111320*Math.cos(lat0), ky = 110540
  let s = 0
  for (let i = 0, j = ring.length-1; i < ring.length; j = i++)
    s += (ring[j][0]-ring[i][0])*kx*(ring[j][1]+ring[i][1])*ky
  return Math.abs(s/2)
}
const buildings = [], lots = []
let estimated = 0
const skip = new Set(['no','roof','carport','canopy','ruins','collapsed','construction_site'])
for (const a of areas(t => t.building && !skip.has(t.building) || t['building:part'] && t['building:part'] !== 'no' && t.height)) {
  const t = a.tags, kind = t.building || t['building:part']
  const footprint = metric(a.polygons[0][0])
  let levels = num(t['building:levels']) + (num(t['roof:levels']) || 0)
  let height = num(t.height)
  let guessed = false
  if (!(levels > 0) && !(height > 0)) { levels = guessFloors(kind,footprint,a.num); guessed = true; estimated++ }
  if (!(height > 0)) height = levels*3.3+1.5
  if (!(levels > 0)) levels = Math.max(1,Math.round((height-1.5)/3.3))
  const letter = kind === 'apartments' && levels < 7 ? 'C' : classes[kind] ?? (t.shop ? 'K' : t.office ? 'O' : '')
  const bbl = String(a.num)
  buildings.push({type:'Feature',geometry:{type:'MultiPolygon',coordinates:a.polygons.map(p => p.map(r => r.map(([x,y]) => [x,y])))},
    properties:{bin:bbl,base_bbl:bbl,mappluto_bbl:bbl,construction_year:String(year(t.start_date) || ''),
      feature_code:t.building === 'construction' ? '5100' : '2100',ground_elevation:'0',height_roof:String(height/FT),
      last_status_type:guessed ? 'Estimated' : 'Mapped',name:t.name ?? '',osm:a.id,kind}})
  const [lon,lat] = a.polygons[0][0][0]
  lots.push({type:'Feature',geometry:null,properties:{bbl,bldgclass:letter ? letter+'1' : '',landuse:String(landuses[letter] ?? 0),
    numfloors:String(levels),yearbuilt:String(year(t.start_date) || 0),lotarea:String(footprint/FT/FT),bldgarea:'',unitsres:'',
    histdist:t.heritage ? 'Heritage' : '',latitude:String(lat),longitude:String(lon)}})
}
console.log('buildings',buildings.length,'of them',estimated,'with estimated floors')

// 3. Streets: drivable highways as the city's centreline draws them.
const roads = {
  motorway:[2,6],trunk:[2,6],motorway_link:[2,2],trunk_link:[2,2],
  primary:[1,4],secondary:[1,3],tertiary:[1,2],unclassified:[1,2],residential:[1,2],living_street:[1,1],
  primary_link:[1,2],secondary_link:[1,2],tertiary_link:[1,1],
  service:[10,1],
}
const streets = []
for (const w of ways.values()) {
  const t = w.tags, road = roads[t.highway]
  if (!road || t.area === 'yes' || t.service === 'parking_aisle' || t.service === 'driveway' || t.access === 'private') continue
  const line = coords(w.refs)
  if (line.length < 2) continue
  const lanes = num(t.lanes) > 0 ? num(t.lanes) : road[1]
  const width = num(t.width) > 0 ? num(t.width) : lanes*3.3+(road[0] === 10 ? 1 : 2)
  const oneway = t.oneway === 'yes' || t.oneway === 'true' || t.oneway === '1' || t.junction === 'roundabout' ? 'FT' : t.oneway === '-1' ? 'TF' : 'TW'
  streets.push({type:'Feature',geometry:{type:'MultiLineString',coordinates:[line]},
    properties:{full_street_name:(t.name || t.ref || '').toUpperCase(),rw_type:String(road[0]),streetwidth:String(width/FT),
      number_total_lanes:String(lanes),trafdir:oneway,carto_display_level:'',highway:t.highway,osm:'w'+w.id}})
}
console.log('streets',streets.length)

// 4. Parks: green and open spaces a swing can land in.
const green = t => ['park','garden','recreation_ground','pitch','playground','common','nature_reserve'].includes(t.leisure) ||
  ['grass','recreation_ground','village_green','meadow','forest'].includes(t.landuse) || t.natural === 'wood'
const parks = areas(green).map(a => ({type:'Feature',geometry:{type:'MultiPolygon',coordinates:a.polygons},
  properties:{name311:a.tags.name ?? '',signname:a.tags.name ?? '',typecategory:a.tags.leisure === 'garden' ? 'Garden' : 'Park',
    acres:String(a.polygons.reduce((s,p) => s+metric(p[0]),0)/4046.86),class:a.tags.leisure ?? a.tags.landuse ?? '',subcategory:'',osm:a.id}}))
console.log('parks',parks.length)

// 5. The land, from the coastline, closed round the box.
const [W,S,E,N] = box
const onEdge = ([x,y]) => Math.abs(x-W) < 1e-9 || Math.abs(x-E) < 1e-9 || Math.abs(y-S) < 1e-9 || Math.abs(y-N) < 1e-9
const inside = ([x,y]) => x > W && x < E && y > S && y < N
// Where segment p-q crosses the box, as a fraction along it.
function crossings(p,q) {
  const out = []
  const dx = q[0]-p[0], dy = q[1]-p[1]
  for (const [v,axis] of [[W,0],[E,0],[S,1],[N,1]]) {
    const d = axis ? dy : dx
    if (!d) continue
    const t = (v-p[axis])/d
    if (t <= 0 || t >= 1) continue
    const pt = [p[0]+dx*t,p[1]+dy*t]
    const other = axis ? pt[0] : pt[1], lo = axis ? W : S, hi = axis ? E : N
    if (other >= lo-1e-12 && other <= hi+1e-12) out.push([t,pt])
  }
  return out.sort((a,b) => a[0]-b[0]).map(c => c[1])
}
// Position round the box, anticlockwise from the south-west corner, 0..4.
function around([x,y]) {
  if (Math.abs(y-S) < 1e-9) return (x-W)/(E-W)
  if (Math.abs(x-E) < 1e-9) return 1+(y-S)/(N-S)
  if (Math.abs(y-N) < 1e-9) return 2+(E-x)/(E-W)
  return 3+(N-y)/(N-S)
}
const corners = [[E,S],[E,N],[W,N],[W,S]]
const coast = joinOpen([...ways.values()].filter(w => w.tags.natural === 'coastline'))
function joinOpen(list) {
  // Join coastline ways end to end; they keep OSM's direction.
  const lines = list.map(w => w.refs.slice())
  const out = []
  while (lines.length) {
    let l = lines.shift(), grown = true
    while (grown && l[0] !== l.at(-1)) {
      grown = false
      for (let k = 0; k < lines.length; k++) {
        if (lines[k][0] === l.at(-1)) { l = l.concat(lines[k].slice(1)); lines.splice(k,1); grown = true; break }
        if (lines[k].at(-1) === l[0]) { l = lines[k].concat(l.slice(1)); lines.splice(k,1); grown = true; break }
      }
    }
    out.push(coords(l))
  }
  return out
}
const runs = [], islands = []
for (const line of coast) {
  if (line.length < 2) continue
  const isRing = line[0][0] === line.at(-1)[0] && line[0][1] === line.at(-1)[1]
  if (isRing && line.every(inside)) { islands.push(ccw(line)); continue }
  // Cut the line into the runs inside the box, each from where it enters
  // to where it leaves.
  let run = inside(line[0]) ? null : null, open = false
  if (inside(line[0])) { run = [line[0]]; open = true }
  for (let k = 1; k < line.length; k++) {
    const p = line[k-1], q = line[k]
    for (const c of crossings(p,q)) {
      if (open) { run.push(c); runs.push(run); run = null; open = false }
      else { run = [c]; open = true }
    }
    if (open && inside(q)) run.push(q)
  }
  // A run whose ends lie inside the box (the extract cut the coastline
  // short) is carried straight out to the nearest edge.
  if (open && run.length > 1) runs.push(run)
}
for (const r of runs) {
  for (const end of [0,1]) {
    const p = end ? r.at(-1) : r[0]
    if (onEdge(p)) continue
    const d = [[p[0]-W,[W,p[1]]],[E-p[0],[E,p[1]]],[p[1]-S,[p[0],S]],[N-p[1],[p[0],N]]].sort((a,b) => a[0]-b[0])[0][1]
    if (end) r.push(d); else r.unshift(d)
  }
}
const land = []
{
  const left = runs.slice()
  while (left.length) {
    let ring = left.shift().slice()
    for (let guard = 0; guard < 1000; guard++) {
      const exit = around(ring.at(-1))
      // The next entry anticlockwise from the exit: this run's own start,
      // or another run's.
      const options = [{start:around(ring[0]),self:true},...left.map((r,k) => ({start:around(r[0]),k}))]
      const ahead = o => ((o.start-exit)%4+4)%4
      options.sort((a,b) => ahead(a)-ahead(b))
      const next = options[0]
      // The box's corners passed on the way.
      for (let c = Math.floor(exit)+1, d = 0; d < 4 && ((c-exit)%4+4)%4 < ahead(next); c++, d++) ring.push(corners[(c-1+4)%4])
      if (next.self) break
      ring = ring.concat(left[next.k])
      left.splice(next.k,1)
    }
    ring.push(ring[0])
    land.push(ccw(ring))
  }
}
land.push(...islands)
if (!land.length) {
  // No coastline crosses the box: all land, unless it lies in the sea.
  land.push(ccw([[W,S],[E,S],[E,N],[W,N],[W,S]]))
  console.log('no coastline in the extract: the whole box is land')
}
const shore = [{type:'Feature',geometry:{type:'MultiPolygon',coordinates:land.map(r => [r])},
  properties:{borocode:'1',boroname:basename(file)}}]
const landArea = land.reduce((s,r) => s+metric(r),0)
console.log('land',land.length,'pieces,',(landArea/1e6).toFixed(2),'km²')

// 6. Write.
const raw = join(root,'raw')
mkdirSync(raw,{recursive:true})
const write = (name,features) => writeFileSync(join(raw,name+'.geojson'),JSON.stringify({type:'FeatureCollection',features}))
write('buildings',buildings)
write('lots',lots)
write('shore',shore)
write('parks',parks)
write('streets',streets)
const fetched = new Date().toISOString()
const page = 'https://www.openstreetmap.org/copyright'
const entry = (dataset,rows) => ({dataset,agency:'OpenStreetMap contributors',id:'osm',page,query:basename(file),fetched,rows})
writeFileSync(join(raw,'sources.json'),JSON.stringify({
  buildings:entry('OpenStreetMap buildings',buildings.length),lots:entry('OpenStreetMap building tags',lots.length),
  shore:entry('OpenStreetMap coastline',1),parks:entry('OpenStreetMap parks and grounds',parks.length),
  streets:entry('OpenStreetMap roads',streets.length),box},null,1))
console.log('wrote',raw)
