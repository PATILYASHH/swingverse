// Mumbai from an OpenStreetMap export, in one step:
//
//   node tools/island/mumbai.mjs path/to/map.osm
//
// Converts the export (osm.mjs), builds the tiles into data/mumbai
// (build.mjs), the street centreline and plan (centreline.mjs, plan.mjs),
// and the Marine Drive race (course.mjs). The extract's raw files go in
// .mumbai/ (not committed).
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

const file = process.argv[2]
if (!file) { console.log('Usage: node tools/island/mumbai.mjs <map.osm>'); process.exit(1) }
const raw = resolve('.mumbai'), out = 'data/mumbai'
mkdirSync(raw,{recursive:true})
const env = {...process.env,ISLAND_DATA:raw,ISLAND_CITY:'mumbai',
  ISLAND_BANDS:process.env.ISLAND_BANDS ?? 'Nariman Point,Cuffe Parade,Churchgate,Marine Lines,Fort,Kalbadevi,Girgaon,Chowpatty'}
const run = (script,...args) => execFileSync(process.execPath,['tools/island/'+script,...args],{env,stdio:'inherit'})
run('osm.mjs',resolve(file))
run('build.mjs','--out',out)
run('centreline.mjs','--out',out+'/centreline.json')
run('plan.mjs','--dir',out)
run('course.mjs','--index',out+'/index.json','--out','src/game/routes/mumbai.js',
  ...(process.env.MUMBAI_RACE ? ['--street',process.env.MUMBAI_RACE] : []),'--title','Marine Drive Run')
