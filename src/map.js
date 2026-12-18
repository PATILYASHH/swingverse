// Which city the page builds: the player's last, kept in this browser, else
// Mumbai, which is also what a browser that keeps nothing gets (the tools
// and tests, with no page, keep Manhattan unless ISLAND_CITY names one). The
// address names it only in a link to a course a player made, whose city it
// is (#c=..., game/courses/code.js). A capture build alone takes ?map= (its
// tools and the film pick a city with it), and with ?proof and no map keeps
// Sunset City, the city its tools were made for. Changing city reloads the
// page, so only one city is ever in memory.
const key = 'swing-map'
export const cities = [
  {name:'mumbai',label:'Mumbai'},
  {name:'manhattan',label:'Manhattan'},
  {name:'sunset',label:'Sunset City'}
]
// The cities built from real map tiles, and the folder of each one's tiles
// (data/<folder>, made by tools/island).
export const tiled = {manhattan:'island',mumbai:'mumbai'}
const names = cities.map(c=>c.name)
const capture = () => typeof __CAPTURE__ !== 'undefined' && !!__CAPTURE__
const here = () => typeof location === 'undefined' ? '' : location.search
const fragment = () => typeof location === 'undefined' ? '' : location.hash
// The city of a course in a link: its first letters, `#c=1m.` or `#c=1s.`.
const course = /^#c=1([msb])\./
export const linkedMap = (hash=fragment()) => ({m:'manhattan',s:'sunset',b:'mumbai'})[course.exec(hash)?.[1]] ?? null
// A new player's city.
// Mumbai becomes the default once its map data is in data/mumbai.
const first = () => 'manhattan'

// A worker of the island is named for its city when the page starts it
// (island/pool.js), and the tools under tools/island name theirs in
// ISLAND_CITY: neither can see the page's choice.
const told = () => {
  const named = typeof self !== 'undefined' && typeof self.name === 'string' ? /^city:(\w+)$/.exec(self.name)?.[1] : null
  if (named) return named
  return typeof process !== 'undefined' ? process.env?.ISLAND_CITY ?? null : null
}

export function chosenMap(search=here(),hash=fragment()) {
  try {
    if (names.includes(told())) return told()
    const asked = capture() ? new URLSearchParams(search) : null
    if (names.includes(asked?.get('map'))) return asked.get('map')
    if (linkedMap(hash)) return linkedMap(hash)
    const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
    if (names.includes(stored)) return stored
    return asked?.has('proof') ? 'sunset' : first()
  } catch {
    return first()
  }
}

// Keep the city the page was opened in as the player's last.
export function remember(name=mapName) {
  try { localStorage.setItem(key,name) } catch {}
}

// The address to reload into a city: this page's own, with no city in it,
// nor a course from a link, which belongs to its own city. A capture page
// that was given ?map= has it changed to the new city.
export function cityAddress(name,href=location.href) {
  const url = new URL(href)
  if (capture() && url.searchParams.has('map')) url.searchParams.set('map',name)
  else url.searchParams.delete('map')
  if (course.test(url.hash)) url.hash = ''
  return url.href
}

export function chooseMap(name) {
  if (!names.includes(name) || name === mapName) return
  remember(name)
  const next = cityAddress(name)
  if (next === location.href) location.reload()
  else location.replace(next)
}

export const mapName = chosenMap()
// Built from tiles: Manhattan or Mumbai. Mumbai has none of Manhattan's
// hand-placed landmarks, harbour or course (island/city.js).
export const island = mapName in tiled
export const mumbai = mapName === 'mumbai'
export const cityName = (name=mapName)=>cities.find(c=>c.name === name)?.label ?? ''
