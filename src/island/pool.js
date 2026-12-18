import {mapName} from '../map.js'
// The island's workers: count of them, of which start begin at once (grow()
// starts the rest), and the queue of jobs they take, the most pressing
// (lowest priority) first. make: a new worker (tests hand in their own).
export function pool(count,start = count,make = () => new Worker(new URL('./worker.js',import.meta.url),{type:'module',name:'city:'+mapName})) {
  const workers = [], queue = [], waiting = new Map()
  // Jobs asked ahead of the page (ahead()), by their message, until the
  // page asks for the same message (run()) and takes them over.
  const early = new Map()
  let serial = 0
  function add() {
    const worker = make()
    worker.busy = null
    worker.onmessage = ({data}) => {
      if (data.ready) { worker.ready = true; return }
      const job = waiting.get(data.id)
      if (!job) return
      if (data.part) { job.part?.(data); return }
      waiting.delete(data.id)
      worker.busy = null
      if (data.error) job.reject(new Error(data.error))
      else job.resolve(data)
      next()
    }
    worker.onerror = event => {
      event.preventDefault?.()
      const job = worker.busy
      if (job) { waiting.delete(job.message.id); job.reject(new Error(event.message || 'island worker failed')) }
      worker.busy = null
      next()
    }
    workers.push(worker)
  }
  for (let k = 0; k < start; k++) add()
  function next() {
    queue.sort((a,b) => a.priority()-b.priority())
    for (const [k,worker] of workers.entries()) {
      if (worker.busy || !queue.length) continue
      // A pinned job waits for its own worker (which keeps what it needs).
      const at = queue.findIndex(j => j.pin == null || j.pin === k)
      if (at < 0) continue
      const job = queue.splice(at,1)[0]
      worker.busy = job
      waiting.set(job.message.id,job)
      worker.postMessage(job.message)
    }
  }
  function queued(message,{priority = () => 0,part,pin = null} = {}) {
    return new Promise((resolve,reject) => {
      queue.push({message:{...message,id:serial++},priority,part,pin,resolve,reject})
      next()
    })
  }
  function run(message,options = {}) {
    const asked = early.size ? early.get(keyOf(message)) : null
    if (asked) {
      early.delete(keyOf(message))
      return asked.take(message,options)
    }
    return queued(message,options)
  }
  return {
    run,
    // Start a job the page will ask for later with the same message: its
    // parts wait for whoever takes it over, and are handed on in the order
    // they came. A job asked ahead that failed (or was dropped) before it
    // sent any part is asked again when it is taken over, as if it had
    // never been asked ahead.
    ahead(message,options = {}) {
      const key = keyOf(message)
      if (early.has(key)) return
      const parts = []
      let to = null, sent = false
      const answer = queued(message,{...options,part:data => { sent = true; if (to) to(data); else parts.push(data) }})
      answer.catch(() => {})
      early.set(key,{take(again,options) {
        to = options.part ?? null
        for (const data of parts.splice(0)) to?.(data)
        return answer.catch(error => {
          if (sent) throw error
          return queued(again,options)
        })
      }})
    },
    // Let go of jobs asked ahead that the page never asked for.
    forget() {
      const keys = new Set(early.keys())
      early.clear()
      if (keys.size) this.drop(message => keys.has(keyOf(message,'id')))
    },
    // Start the rest, or one more (one: true); whether all have started.
    grow(one = false) {
      while (workers.length < count) { add(); if (one) break }
      next()
      return workers.length >= count
    },
    // Let every worker go, if none has work; jobs wait for grow().
    retire() {
      if (queue.length || workers.some(w => w.busy)) return false
      for (const w of workers) w.terminate()
      workers.length = 0
      return true
    },
    // Let every worker go now, and every job with them.
    close() {
      early.clear()
      for (const job of [...queue.splice(0),...waiting.values()]) job.reject(new Error('closed'))
      waiting.clear()
      for (const w of workers) w.terminate()
      workers.length = 0
    },
    get idle() { return !queue.length && workers.every(w => !w.busy) },
    // Whether a worker has started (its script come and run).
    get started() { return workers.some(w => w.ready) },
    get size() { return workers.length },
    pending:() => queue.length+workers.filter(w => w.busy).length,
    drop(test) {
      for (let k = queue.length-1; k >= 0; k--) if (test(queue[k].message)) {
        queue[k].reject(new Error('dropped'))
        queue.splice(k,1)
      }
    }
  }
}

// Workers hired before the build that needs them: staff(low) makes them.
// take(low,wanted) hands them over if they were hired for that tier and
// the build wants them; any others are let go, as are those dismissed
// (a build that never began). Hired once.
export function hiring(staff) {
  let hired = null
  return {
    hire(low) { hired ??= {low:!!low,shop:staff(!!low)} },
    take(low,wanted) {
      const was = hired
      hired = null
      if (was && wanted && was.low === !!low) return was.shop
      was?.shop.close()
      return null
    },
    dismiss() {
      hired?.shop.close()
      hired = null
    }
  }
}

// A message as text, the same whatever order its keys were written in
// (an array keeps its order); skip: a key of the message itself left out.
export function keyOf(message,skip = null) {
  const sorted = value => Array.isArray(value) ? value.map(sorted) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k,sorted(value[k])])) : value
  const top = Object.fromEntries(Object.entries(message).filter(([k]) => k !== skip))
  return JSON.stringify(sorted(top))
}
