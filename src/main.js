import {Texture} from 'three'
import {load,person} from './load.js'
import {makeStage,makeRenderer} from './render/index.js'
import {openContext,stillborn} from './render/open.js'
import {release} from './render/release.js'
import {play,beat} from './game/play.js'
import {controls} from './game/controls.js'
import {outfitPanel} from './game/input/outfits.js'
import {createSound} from './sound.js'
import {cameraAssist} from './game/input/assist.js'
import {haptics} from './game/input/haptics.js'
import {study} from './study.js'
import {playStats} from './game/stats.js'
import {raceAttempts} from './game/attempts.js'
import {course as chosen} from './game/routes/chosen.js'
import {lookOf} from './game/look.js'
import {perf} from './perf.js'
import {firstView,atBottom,picked,probe} from './probe.js'
import {figureShadows} from './player/shade.js'
import {graphics,returns} from './graphics.js'
import {looker} from './render/fault.js'
import {vitals,refusal,family} from './vitals.js'
import {leaderboard,ownBest} from './game/routes/board.js'
import {savedBest} from './game/routes.js'
import {closet} from './game/closet.js'
import {webs,swatch} from './game/fiber/webs.js'
import {racePanel} from './game/routes/panel.js'
import {island,remember,linkedMap,mapName} from './map.js'
import {splitMode} from './island/perf/runs.js'
import {earlyMode,androidPhone} from './island/perf/early.js'
import {livePill,citySwitch,hold} from './game/live.js'

let canvas=document.getElementById('scene')
const screen=document.getElementById('dawn')
const dial=document.getElementById('dawn-progress')
const message=document.getElementById('dawn-message')
const percent=document.getElementById('dawn-percent')
const params=new URLSearchParams(location.search)
const proof=__CAPTURE__&&params.has('proof')
// The capture target can also run the real loop and menus, to test them step by step.
const live=proof&&params.has('live')
let lost=false,again=false,refused='silent'
// Whether a context has lived, whether the game has drawn its first frame, and
// what a loss now would end (realtime): a run under way, the course maker.
// While the first one is being opened, its loss is not the page's.
let opening=false,lived=false,started=false,ending=()=>({})
const later=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()))
// In Manhattan a phone's High stays within the light tier's pixels and samples.
const gfx=graphics(params,proof,{capPhoneHigh:island,city:mapName}),{low,quality,portions}=gfx
const report=proof?null:vitals()
// Whether the island starts its workers with the page (island/perf/early.js):
// chosen once, here, before they could be: always on an Android phone, else
// half of pages each way, counted.
const early=island?earlyMode(params.get('early'),androidPhone({agent:navigator.userAgent,
  coarse:matchMedia('(pointer:coarse)').matches,width:window.screen.width,height:window.screen.height}),proof):null
if(early?.drawn)report?.early(early.on?'on':'off')
// Each city's builder is a module of its own, and a page loads only its
// city's, asked for as the page starts: it arrives beside the scene. Started
// early, the island's workers start as soon as it has come, to be ready for
// its build.
const islandModule=island?import('./island/index.js').then(m=>{if(early.on)m.hire(low);return m}):null
const builder=island?islandModule.then(m=>m.island):import('./world.js').then(m=>m.city)

function progress(value){
  const v=Math.max(Number(dial.getAttribute('aria-valuenow')),Math.round(value*100))
  dial.setAttribute('aria-valuenow',v)
  dial.style.setProperty('--fraction',v/100)
  percent.textContent=v+'%'
}

function failed(reason,error){
  if(error)report?.error(error)
  report?.stage('failed')
  screen.classList.remove('ready')
  screen.classList.add('error')
  message.textContent=reason
  screen.querySelector('button').hidden=false
}

function watch(scene){
  scene.addEventListener('webglcontextlost',e=>{
    // A canvas tried or given up while opening (render/open.js). Nothing else
    // hears of it either, or the browser would go on trying to restore it.
    if(opening||scene!==canvas)return e.stopImmediatePropagation()
    gone(e)
  })
  scene.addEventListener('webglcontextcreationerror',e=>{refused=refusal(e.statusMessage)})
  // When the browser hands the context back, reload by itself, a few times at
  // most (graphics.js, returns). After that the button does.
  scene.addEventListener('webglcontextrestored',()=>{
    if(scene!==canvas)return
    report?.restored()
    if(again)inSight(anew)
  })
}
function gone(e){
  e?.preventDefault()
  if(lost)return
  lost=true
  report?.lost(gfx.before,gfx.lowest(canvas.clientWidth,canvas.clientHeight))
  // The scene's source data is released after upload, so it cannot be
  // restored in place. Reload, on the lighter tier.
  const ended=ending()
  again=gfx.lost({playing:started,...ended})
  // Where every context was lost at birth (render/open.js), nothing the page
  // can ask for helps, lighter graphics least: the browser must start afresh.
  const button=()=>failed(lived?'The graphics connection was lost. Try again with lighter graphics.':
    'The browser’s graphics have stopped. Close the browser completely, then open it again.')
  // A page that shows an error already keeps its button.
  if(!again||!lived||screen.classList.contains('error'))return button()
  screen.classList.remove('ready')
  percent.textContent=''
  message.textContent='Restarting the graphics.'+over(ended)
  // The browser most often gives the context back within a second or two.
  inSight(()=>setTimeout(button,returns.wait))
}
// Reload by itself, counted (graphics.js, returns.most).
const anew=()=>{if(gfx.reload())location.reload()}
const over=({run})=>run?' Your run has ended.':''
// Now, or when the player comes back to a page out of sight.
function inSight(then){
  if(!document.hidden)return then()
  document.addEventListener('visibilitychange',function seen(){
    if(document.hidden)return
    document.removeEventListener('visibilitychange',seen)
    then()
  })
}
watch(canvas)
function fresh(old){
  canvas=old.cloneNode(false)
  watch(canvas)
  old.replaceWith(canvas)
  return canvas
}
screen.querySelector('button').onclick=()=>location.reload()

// Someone other than Rook: their model and their module, fetched together,
// once. Without them, for any reason, Rook plays.
const arrivals=new Map()
function join(who){
  if(!who.look)return Promise.resolve(null)
  if(!arrivals.has(who.id))arrivals.set(who.id,Promise.all([person(who.id),who.look()])
    .then(([asset,look])=>({id:who.id,asset,look})).catch(()=>{
      arrivals.delete(who.id)
      return null
    }))
  return arrivals.get(who.id)
}

// The fastest finish this browser knows of: its own best splits, or its
// best on the boards, in hundredths.
function fastest(){
  const times=[savedBest()?.at(-1),ownBest()].filter(t=>t>0)
  return times.length?Math.min(...times):null
}

function realtime(ctx,game,wardrobe){
  const sound=createSound()
  const assist=cameraAssist(),pulse=haptics()
  // Sound and music are on by default. Browsers let them start on the first key or tap.
  for(const type of ['keydown','pointerdown','pointerup','touchend'])addEventListener(type,()=>{sound.start()},{capture:true})
  // Both records carry the look played in: three short ids, nothing more.
  const looking=()=>lookOf(wardrobe)
  const stats=playStats(looking)
  const {state,race}=game
  // One record per race attempt, beside the play counts and under their switch.
  const attempts=raceAttempts(stats,race,()=>({course:chosen.version,physics:chosen.physics,input:ui.device,
    assist:assist.on&&ui.device==='touch',tier:low?'low':'high',veteran:!!savedBest()}),looking)
  // A finished run goes on the board from its results card.
  const board=leaderboard()
  let card=0,tabbed=false,prize=[]
  // Courses players make (game/courses), once loaded, and the attempts at a
  // published one, recorded as the city's are, under its key.
  let courses=null,coming=null,courseRace=null,courseKey=null,courseAttempts=null
  ending=()=>{
    const run=race.state==='run'||!!courses?.running
    attempts?.lost()
    courseAttempts?.lost()
    // The maker, or a test run from it. A course from a link is in the address.
    return {run,maker:!!courses?.current&&!linkedMap()}
  }
  const actions={
    sound,
    toggleNight(){state.night=!state.night;sync()},
    togglePause(){
      // The course maker and a course's own cards hold the game until done.
      if(courses?.holds)return
      state.paused=!state.paused
      // Opening the menu is a moment to look for a board that was out of reach.
      if(state.paused){stats?.idle();board.retry()}
      // Closing the results card returns the city to free roam, with no
      // course until a restart.
      else{
        tabbed=false
        if(race.finished)race.roam()
        // The same for a published course's run, which ends the course.
        courses?.roam()
      }
      sync()
    },
    quality(){gfx.cycle();sync()},
    toggleSound(){sound.toggle();sync()},
    toggleMusic(){sound.toggleMusic();sync()},
    assist,
    haptics:pulse,
    toggleAssist(){assist.set(!assist.on);sync()},
    toggleHaptics(){pulse.set(!pulse.on);sync()},
    board(){tabbed=false;panel.board('menu')},
    // Tab, from play or the pause menu: the leaderboard, and Tab again to leave it.
    leaderboard(){
      if(!board.available)return
      if(panel.showing){
        panel.back()
        if(tabbed)this.togglePause()
      }else{
        tabbed=!state.paused
        if(tabbed)this.togglePause()
        panel.board(race.finished||courses?.finished?'results':'menu',tabbed)
      }
    },
    // T, a tap on the race's arrow or a click of the right stick turns the
    // view to the sphere the race leads to.
    face(){if(!state.paused)game.lens.face()},
    // R always goes back to the summit. During a run or on its results
    // card that clears the race too, for a clean retry from the start.
    // During a course a player made, its own start; in the maker, nothing.
    reset(){
      if(courses?.holds)return
      if(courses?.racing)courseAttempts?.restart()
      if(courses?.retry())return resume()
      heard();attempts?.restart();stats?.reset();game.summit();resume()
    },
    // Make a course, from the pause menu (game/courses).
    maker(){making().then(c=>{if(!c)return;resume();c.make()})},
    // Out of a course from a link, into free roam where the player is.
    leaveCourse(){courses?.leave()},
    // On a course this browser published, its page, with its link.
    ownCourse(){courses?.page()},
    // The course list: this city's own race, from its start, out of the
    // maker or any course; or a community course, raced as its link would
    // be, in its own city.
    mainCourse(){
      const away=!!courses?.current
      courses?.home()
      if(away||race.roaming||race.finished||race.state==='idle')this.reset()
      if(away)race.retitle()
    },
    pickCourse(entry){
      if(entry.city&&entry.city!==mapName){location.hash='c='+entry.code+'&p='+entry.id;return}
      making().then(c=>{if(c?.choose(entry))resume()})
    }
  }
  const ui=controls(canvas,actions)
  // The Character panel, offered to the pause menu: a person, an outfit or a
  // rope color applies at once, on the figure behind it.
  const character=outfitPanel({wardrobe:{
    get list(){return wardrobe.list},
    get worn(){return wardrobe.worn},
    choose(id){
      const answer=wardrobe.choose(id)
      game.actor.wear(answer.set)
      refresh=true
      return answer
    },
    // Only the people whose models were packed with this build.
    people:wardrobe.people.filter(p=>!p.look||__PEOPLE__[p.id]),
    get person(){return wardrobe.person},
    // Rook changes at once; anyone else once their model has arrived.
    async cast(id){
      const who=wardrobe.cast(id)
      const joined=who.look?await join(who):null
      if(who.look&&!joined)return wardrobe.cast(game.playing)
      if(wardrobe.person!==who)return wardrobe.person
      const next=game.swap(who.id,joined?.asset,joined?.look)
      // Their own outfit, unless the player has picked one.
      next.wear(wardrobe.worn)
      release(ctx,next.root)
      refresh=true
      return who
    },
    webs:webs.map(r=>({id:r.id,name:r.name,swatch:swatch(r)})),
    get web(){return wardrobe.web},
    dye(id){
      game.web(wardrobe.dye(id))
      refresh=true
    }
  }})
  ui.menu.offer(character)
  const panel=racePanel({host:ui.menu.raceCard,board,view:ui.menu.view,device:()=>ui.device,
    outfits:()=>ui.menu.openPanel('race')})
  ui.menu.raceKeys=panel.navigate
  board.on(e=>{if(e.type==='status')sync()})
  board.probe()
  // How many are playing now. A click opens the leaderboard, as Tab does.
  const playing=livePill({async open(){
    if(!board.available)await board.retry()
    if(board.available&&!panel.showing)actions.leaderboard()
  }})
  // The course list: each city's own course, which is the way to the other
  // city (this one is the player's last), then the community's
  // (courses/pick.js), with Make a course. It stays in reach on
  // the pause card: the menu keeps it above its backdrop, and Escape or B
  // closes the list before they resume.
  const switcher=citySwitch({courses:{load:()=>import('./game/courses/pick.js'),host:{
    current:()=>courses?.current??null,main:()=>actions.mainCourse(),race:entry=>actions.pickCourse(entry),
    make:()=>actions.maker()}}})
  ui.menu.keep(switcher.node,()=>{
    if(!switcher.node.classList.contains('open'))return false
    switcher.open(false)
    return true
  })
  if(!proof)remember()
  // Courses players make: the maker, and a course a link brings, loaded the
  // first time either is wanted and never before.
  // Offline, it comes to nothing and is asked for again next time.
  const making=()=>coming??=import('./game/courses/index.js').then(m=>courses??=m.courses({ctx,game,resume,
    home:()=>actions.reset(),input:()=>ui.device,
    bell(index,last){
      sound.effect((bell,out)=>chime(bell,out,index,last))
      ui.rumble?.(last?.55:.2,last?.85:.5,last?140:65)
    },
    // The city's race gives way: a run under way ends as a restart would,
    // and `all` turns its course off until the next restart.
    leave(all){
      if(race.state==='run')attempts?.restart()
      if(all||race.state==='run')race.roam()
    },
    // A published course races for its own board, on the city's results
    // card and leaderboard, and its finish comes up as the city's does.
    board(use){panel.use(use)},
    finish(result){
      state.paused=true
      stats?.idle()
      panel.results(result,[])
      sync()
    },
    // Its race, and its key, for the attempts at it; none when it is done.
    track(other,key){
      courseAttempts?.restart()
      courseRace=other
      courseKey=key
      if(other)courseAttempts??=raceAttempts(stats,{get elapsed(){return courseRace?.elapsed??0},get state(){return courseRace?.state??'idle'}},
        ()=>({course:courseKey,physics:chosen.physics,input:ui.device,assist:assist.on&&ui.device==='touch',
          tier:low?'low':'high',veteran:!!courseRace?.best}),looking)
    },
    heard(news){if(courseRace)courseAttempts?.heard(news)}})).catch(()=>coming=null)
  if(linkedMap())making().then(c=>c?.arrived(location.hash))
  // Back in the maker after a lost graphics context, the course on its bench.
  else if(gfx.returned?.maker)actions.maker()
  // A course's link pasted over this page's address: load it.
  addEventListener('hashchange',()=>{if(linkedMap())location.reload()})

  let prev=performance.now(),lastStep=prev,pending=0,refresh=false,resize=false,moved=false
  // A streamed city is arriving while it has tiles or layers on their way in.
  const pace=gfx.pace(ctx.renderer,()=>{resize=true},()=>ctx.island?.pending>0)

  function fit(){
    const {clientWidth:w,clientHeight:h,width,height}=canvas
    ctx.resize(...pace.size(w,h))
    if(canvas.width!==width||canvas.height!==height)report?.did('size')
    resize=refresh=false
  }

  // What the race has said since the last frame.
  function heard(){
    for(let news;(news=race.poll());){
      attempts?.heard(news)
      if(news.type==='start'){card=0;prize=[]}
      else if(news.type==='pass'){
        sound.effect((bell,out)=>chime(bell,out,news.index,news.last))
        ui.rumble?.(news.last?.55:.2,news.last?.85:.5,news.last?140:65)
      }
      else if(news.type==='finish'){
        card=game.t+.2
        // Any finish opens what it earns, board or no board.
        prize=wardrobe.finish(race.result.time)
      }
    }
  }

  function resume(){
    tabbed=false
    ui.reset()
    state.paused=false
    sync()
  }
  function sync(){
    ui.sync({...state,sound:sound.on,music:sound.music,assist:assist.on,haptics:pulse.on,
      boundary:game.motor.action.boundary,quality:quality.mode,board:board.available})
    sound.update(game.listen())
    pending=0;lastStep=prev=performance.now()
    refresh=true
  }

  addEventListener('resize',()=>{resize=true})
  document.addEventListener('visibilitychange',()=>{
    lastStep=prev=performance.now()
    pending=0
    pace.reset()
  })
  fit()
  sync()
  function paint(now){
    if(lost)return
    const called=performance.now()
    requestAnimationFrame(paint)
    if(document.hidden)return
    report?.turn()
    // The city's name shows in play and on the pause card, which draws no
    // frames, so it is asked here, before a paused frame returns.
    switcher.show(!ui.hide&&(!state.paused||ui.menu.card))
    switcher.name(courses?.title)
    // A queued callback may predate a reset or resume.
    now=Math.max(now,prev)
    const elapsed=(now-prev)*.001
    prev=now
    if((state.paused||!elapsed)&&!refresh&&!resize)return
    // The course maker, or the way to a course's start, draws the frame.
    if(courses?.holds){
      const again=resize||refresh
      if(resize)fit()
      refresh=false
      courses.frame(elapsed,again)
      return
    }
    if(!state.paused)pending+=Math.min(elapsed,12*beat)
    // Rounded timestamps can alternate missed and double ticks at 60 Hz.
    // Within 1 ms of a tick, favour a regular cadence and carry the error.
    const span=(now-lastStep)*.001
    const expected=Math.max(1,Math.round(elapsed/beat))
    const regular=Math.abs(span-beat)<=.001||Math.abs(elapsed-expected*beat)<=.001
    const slack=regular?.001:0
    // Cap physics catch-up to avoid a spiral on slow devices. Apportion
    // the visible wall time across those ticks for actual playtime and FPS.
    const clock=Math.max(beat,Math.min(elapsed,3)/12)
    // How many ticks this frame runs. The pointer is read once, on the
    // first: the view draws what it read over all of them (camera.js).
    let due=0
    for(let left=pending;left+1e-8+(due<expected?slack:-slack)>=beat&&due<12;left-=beat)due++
    let n=0
    const began=perf.now()
    while(pending+1e-8+(n<expected?slack:-slack)>=beat&&n<12){
      // The view looks after itself for a thumb, and only for a thumb.
      game.lens.assist=assist.on&&ui.device==='touch'
      const input=ui.read()
      if(!moved&&(input.x||input.y||input.jump||input.grip||input.dive)){
        moved=true
        report?.stage('input')
      }
      const look=ui.look(beat)
      look.span=due-n
      game.step(input,look)
      ui.feel?.(game.motor.action)
      stats?.step(input,ui.device,game.motor.action,game.challengeOn,game.finished,beat,clock)
      attempts?.step(!!(input.x||input.y||input.jump||input.grip||input.dive),beat)
      if(courseRace)courseAttempts?.step(!!(input.x||input.y||input.jump||input.grip||input.dive),beat)
      pending-=beat
      n++
      if(sound.enabled)sound.update(game.listen())
    }
    const {frame}=perf
    frame.step=perf.now()-began
    // Count new game frames. Fast displays may call paint several times per tick.
    if(n){
      stats?.painted()
      lastStep=now
    }
    heard()
    courses?.heard()
    // The card comes up as the finish is crossed, once its flash has cleared.
    if(card&&!state.paused&&game.t>=card){
      card=0
      if(race.finished){
        state.paused=true
        stats?.idle()
        panel.results(race.result,prize)
        prize=[]
        sync()
      }
    }
    if(!n&&!refresh&&!resize)return
    if(resize)fit()
    refresh=false
    ui.sync({sound:sound.on,music:sound.music,boundary:game.motor.action.boundary})
    const drawing=perf.now()
    game.render(n*beat,ui.hide)
    playing.show(!state.paused&&!ui.hide)
    frame.render=perf.now()-drawing
    if(n){
      // The governor sees the wall time between drawn frames and how much
      // of it the main thread used. A new scale applies from the next frame.
      pace.frame(span,frame.step+frame.render,now)
      report?.played(span,performance.now()-called)
    }
  }
  requestAnimationFrame(paint)
}

async function start(){
  progress(.018)
  if(gfx.returned){
    message.textContent='Graphics restarted.'+over(gfx.returned)
    report?.returned()
  }
  // Materials can compile while their paintings and the actor download.
  // Keep the same texture objects when the decoded images arrive.
  const sky=new Texture(),art={east:new Texture(),flight:new Texture()}
  // Who this browser plays, their outfit and rope color, read before loading:
  // anyone but Rook brings a model of their own.
  const wardrobe=closet({best:fastest})
  const joining=join(wardrobe.person)
  let downloaded=0,built=0,loadError
  const loading=load(n=>{
    downloaded=.2*n
    progress(built+downloaded)
  },low,{sundown:sky,...art}).then(scene=>{
    report?.stage('scene')
    return scene
  }).catch(error=>{loadError=error})
  async function checkpoint(){
    await later()
    if(loadError)throw loadError
  }
  await checkpoint()
  let mark=perf.span('boot')
  let opened
  try{
    opening=true
    opened=await openContext(canvas,makeRenderer,fresh)
  }finally{
    opening=false
    // Tally the visit with its GPU family, or with none when WebGL 2 is missing.
    report?.gpu(opened?.renderer.getContext())
    report?.stage('page')
  }
  lived=true
  report?.opened(opened.tried)
  // On an iPhone or iPad vertex fields are padded (render/pad.js). In the
  // light capture build ?pads asks for it.
  const apple=!proof&&family(opened.renderer.getContext())==='apple'
  const pads=portions&&(apple||!!proof&&params.has('pads'))
  const ctx=makeStage(opened.renderer,{sky,art,low,portions,pads,quality})
  // Where the load's time goes (vitals.js): what goes to the card while the
  // city is built counts as uploads.
  if(report){
    ctx.phase=name=>report.phase(name)
    const send=ctx.send
    ctx.send=meshes=>{
      const was=report.phase('uploads')
      report.did('tile')
      try{send(meshes)}finally{report.phase(was)}
    }
    const {rebake}=ctx
    ctx.rebake=part=>{
      report.did('bake')
      rebake(part)
    }
  }
  // There too, a loss in the load is counted under the step that failed
  // (render/fault.js).
  const look=report&&apple&&matchMedia('(pointer:coarse)').matches?looker(opened.renderer.getContext(),report):null
  if(look){
    ctx.step=look
    report.begin('made')
  }
  // How the island draws its squares; half of pages each way, counted.
  const split=splitMode(params.get('split'),!!opened.renderer.getContext().getExtension('WEBGL_multi_draw'),proof?0:Math.random(),
    matchMedia('(pointer:coarse)').matches)
  ctx.split=split.mode
  if(split.drawn)report?.split(split.mode)
  const w=canvas.clientWidth,h=canvas.clientHeight
  const factor=proof?1:gfx.nominal(w,h)
  ctx.resize(w*factor,h*factor)
  built=.06
  progress(built+downloaded)
  mark=perf.span('stage',mark)
  await checkpoint()
  ctx.early=!!early?.on
  report?.phase('city')
  const build=await builder
  await build(ctx,async n=>{
    built=.06+n*.60
    progress(built+downloaded)
    // The last checkpoint precedes source release and the shadow bake.
    if(n===1){
      const was=report?.phase('download')
      await loading
      report?.phase(was)
    }
    await checkpoint()
  })
  mark=perf.span('city',mark)
  await ctx.step('player')
  report?.stage('world')
  report?.phase('download')
  const {asset}=await loading
  report?.phase('rest')
  progress(.87);await later()
  mark=perf.now()
  const first=await joining
  if(!first&&wardrobe.person.look)wardrobe.cast('rook')
  const game=play(ctx,asset,first)
  // The outfit and rope color this browser chose, on before the first frame.
  game.actor.wear(wardrobe.worn)
  game.web(wardrobe.web)
  ctx.shapes.length=0
  if(!proof)game.summit()
  report?.phase('draws')
  await ctx.step('programs')
  ctx.prime()
  release(ctx,game.actor.root)
  mark=perf.span('player',mark)
  // A linked shader can still stall the first turn when its geometry and
  // samplers reach the driver for the first time. Exercise the other sides
  // on a small buffer under the loading screen, without advancing the game.
  if(!proof){
    const {camera}=ctx, q=camera.quaternion.clone()
    const spot=camera.position.clone(),pivot=game.motor.position
    const yAxis=pivot.clone().set(0,1,0)
    const scale=Math.min(factor,320/Math.max(1,w,h))
    await ctx.step('drawn',()=>ctx.resize(w*scale,h*scale))
    for(const turn of [1,2,3]){
      const yaw=turn*Math.PI/2
      camera.position.copy(spot).sub(pivot).applyAxisAngle(yAxis,yaw).add(pivot)
      camera.quaternion.copy(q)
      camera.rotateOnWorldAxis(yAxis,yaw)
      game.render(0,true)
      if(turn===1)await ctx.step('turned')
      progress(.93+.017*turn)
      await later()
    }
    camera.position.copy(spot)
    camera.quaternion.copy(q)
    await ctx.step('picture',()=>ctx.resize(w*factor,h*factor))
    ctx.cut?.()
  }
  progress(.985);await later()
  game.render(0,proof)
  // On some pages in Manhattan, how the first view's frame splits between work of a fixed
  // size and work that goes with pixels (probe.js), for the frame-rate tally.
  if(!proof&&mapName==='manhattan'&&picked({coarse:matchMedia('(pointer:coarse)').matches,
    side:Math.min(window.screen.width,window.screen.height),lost:gfx.before})){
    // Half of them where Auto ends, then back to their own level and buffer
    // before anything is shown.
    const render=()=>game.render(0),gl=ctx.renderer.getContext(),size=(a,b)=>ctx.resize(a,b)
    const bottom=Math.random()<probe.bottom?gfx.bottom(w,h):null
    if(bottom){
      const was={level:quality.level,scale:quality.scale}
      const level=(l,scale)=>{quality.setLevel(l);quality.scale=scale}
      report?.probe(atBottom(render,gl,size,level,w*factor,h*factor,bottom,was),'bottom')
    }
    else report?.probe(firstView(render,gl,size,w*factor,h*factor))
    ctx.cut?.()
  }
  if(!proof)gfx.measure(()=>game.render(0),ctx.renderer.getContext(),w,h)
  report?.started(gfx.started)
  if(lost)return
  started=true
  // The figures' shadows from fewer triangles, now that loading is over:
  // in Manhattan, where the city's shade hides most of the difference, and
  // never in a capture, which must draw the same every time.
  if(!proof&&island)figureShadows.begin()
  // From here a shadow bake is small enough to go to the card in one piece
  // again (render/portions.js).
  ctx.portions=false
  perf.span('first frames',mark)
  perf.span('ready')
  report?.stage('frame')
  progress(1)
  await later()
  if(proof){
    screen.hidden=true
    window.study=study(ctx,game)
    if(live){
      game.summit()
      realtime(ctx,game,wardrobe)
    }
  }else{
    screen.classList.add('ready')
    // "Made with RenderBoy" reads in full through loading, then folds to
    // its logo as the count of players does (game/live.js).
    setTimeout(()=>document.getElementById('made-with')?.classList.add('folded'),hold)
    realtime(ctx,game,wardrobe)
    gfx.ready()
  }
}

start().catch(error=>{
  console.error(error)
  // Workers hired for a build that never began go.
  islandModule?.then(m=>m.dismiss()).catch(()=>{})
  // No try gave a context that works. Its own word of that may have come, and
  // been passed over, while it was being tried.
  if(!lived&&stillborn(canvas))gone()
  if(lost)return
  // With no context at all, tally why, beside the error itself.
  if(String(error).includes('Error creating WebGL')){
    report?.error('WebGL 2 refused: '+refused)
    // Chrome's two minutes after a second loss: this browser can play.
    if(refused==='blocked'){
      const again=gfx.spare
      if(again)setTimeout(()=>inSight(anew),gfx.pause)
      return failed('The browser has paused the graphics for two minutes. '+
        (again?'The game starts again by itself.':'Try again after that.'),error)
    }
  }
  failed(String(error).includes('WebGL')?
    'This scene needs a browser with WebGL 2 enabled.':'The scene could not load.',error)
})

// The cue for a checkpoint: a bright bell, a step up a five-note scale each time,
// and a rising chord at the last one. Played with the other sounds, through out.
const step=index=>12*Math.floor(index/5)+[0,2,4,7,9][index%5]
function chime(bell,out,index,last){
  const at=bell.currentTime, root=293.66, loud=last ? .55 : 1
  const notes=last ? [0,4,7,12].map((n,i)=>[root*2**((step(index)+n-12)/12),i*.07,.9]) : [[root*2**(step(index)/12),0,.5]]
  for(const [pitch,delay,length] of notes) for(const [type,ratio,level] of [['triangle',1,.2],['sine',2,.09],['sine',3.01,.04]]){
    const tone=bell.createOscillator(), gain=bell.createGain()
    tone.type=type; tone.frequency.value=pitch*ratio
    gain.gain.setValueAtTime(0,at+delay)
    gain.gain.linearRampToValueAtTime(level*loud,at+delay+.006)
    gain.gain.exponentialRampToValueAtTime(.0001,at+delay+length)
    tone.connect(gain).connect(out)
    tone.start(at+delay); tone.stop(at+delay+length+.05)
  }
}
