/**
 * Socket.IO integration tests for room pairing and move relay.
 * Requires server running on port 4000.
 * Run: node tests/socket.test.js
 */
const { io } = require('../client/node_modules/socket.io-client/build/cjs/index.js')

const URL = process.env.SOCKET_URL || 'http://localhost:4000'
let passed = 0
let failed = 0

function assert(condition, message) {
  if (condition) {
    passed++
    console.log(`  ✓ ${message}`)
  } else {
    failed++
    console.error(`  ✗ ${message}`)
  }
}

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { transports: ['websocket'], timeout: 5000, forceNew: true })
    const timer = setTimeout(() => reject(new Error('connect timeout')), 6000)
    socket.on('profile', (p) => { socket.profile = p })
    socket.on('connect', () => { clearTimeout(timer); resolve(socket) })
    socket.on('connect_error', (e) => { clearTimeout(timer); reject(e) })
  })
}

function once(socket, event, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeout)
    socket.once(event, (data) => { clearTimeout(timer); resolve(data) })
  })
}

async function run() {
  console.log('\n=== Socket.IO — connection ===')
  const a = await connect()
  assert(a.connected, 'client A connects')
  assert(a.profile && a.profile.rating === 200, 'receives guest profile with rating 200')

  console.log('\n=== Socket.IO — register & login ===')
  const user = `test_${Date.now()}`
  const reg = await new Promise((res) => {
    a.emit('register', { username: user, password: 'secret123' }, res)
  })
  assert(reg && reg.ok, 'register succeeds')

  const badLogin = await new Promise((res) => {
    a.emit('login', { username: user, password: 'wrong' }, res)
  })
  assert(badLogin && badLogin.error === 'bad_password', 'wrong password rejected')

  const goodLogin = await new Promise((res) => {
    a.emit('login', { username: user, password: 'secret123' }, res)
  })
  assert(goodLogin && goodLogin.ok, 'correct login succeeds')

  console.log('\n=== Socket.IO — rooms ===')
  const roomId = await new Promise((res) => {
    a.emit('create_room', null, res)
  })
  assert(roomId && roomId.roomId, 'create room returns id')

  const b = await connect()
  const joinFail = await new Promise((res) => {
    b.emit('join_room', 'nonexistent-room', res)
  })
  assert(joinFail && joinFail.error === 'not_found', 'join invalid room fails')

  const joinOk = await new Promise((res) => {
    b.emit('join_room', roomId.roomId, res)
  })
  assert(joinOk && joinOk.ok, 'second player joins room')

  const joinFull = await new Promise(async (res) => {
    const c = io(URL)
    await new Promise((r) => c.on('connect', r))
    c.emit('join_room', roomId.roomId, (r) => { res(r); c.disconnect() })
  })
  assert(joinFull && joinFull.error === 'full', 'third player cannot join full room')

  console.log('\n=== Socket.IO — quick match ===')
  const q1 = await connect()
  const q2 = await connect()
  const paired1Promise = once(q1, 'paired')
  const paired2Promise = once(q2, 'paired')
  q1.emit('quick_match')
  q2.emit('quick_match')
  const paired1 = await paired1Promise
  const paired2 = await paired2Promise
  assert(paired1.roomId && paired1.roomId === paired2.roomId, 'quick match pairs into same room')

  console.log('\n=== Socket.IO — move relay ===')
  const m1 = await connect()
  const m2 = await connect()
  m1.emit('quick_match')
  await once(m1, 'waiting')
  m2.emit('quick_match')
  const p1 = await once(m1, 'paired')
  const room = p1.roomId
  const movePromise = once(m2, 'move')
  m1.emit('move', { room, move: { from: 'e2', to: 'e4' } })
  const relayed = await movePromise
  assert(relayed && relayed.move.from === 'e2', 'move relayed to opponent')

  console.log('\n=== Socket.IO — disconnect ===')
  const d1 = await connect()
  const d2 = await connect()
  const roomRes = await new Promise((res) => d1.emit('create_room', null, res))
  await new Promise((res) => d2.emit('join_room', roomRes.roomId, res))
  const leftPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for opponent-left')), 8000)
    d1.on('opponent-left', () => { clearTimeout(timer); resolve() })
  })
  await new Promise((r) => setTimeout(r, 200))
  d2.disconnect()
  await leftPromise
  assert(true, 'opponent-left emitted on disconnect')

  a.disconnect()
  b.disconnect()
  q1.disconnect()
  q2.disconnect()
  m1.disconnect()
  m2.disconnect()
  d1.disconnect()

  console.log(`\n=== Socket results: ${passed} passed, ${failed} failed ===\n`)
  process.exit(failed > 0 ? 1 : 0)
}

run().catch((err) => {
  console.error('Socket tests failed:', err.message)
  process.exit(1)
})
