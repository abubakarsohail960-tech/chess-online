/**
 * Automated tests for chess rules (chess.js) and server ELO logic.
 * Run: npm test
 */
const { Chess } = require('../client/node_modules/chess.js/dist/cjs/chess.js')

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

// Mirror server updateElo
function updateElo(rA, rB, scoreA, k = 32) {
  const ea = 1 / (1 + Math.pow(10, (rB - rA) / 400))
  const eb = 1 / (1 + Math.pow(10, (rA - rB) / 400))
  const newA = Math.round(rA + k * (scoreA - ea))
  const newB = Math.round(rB + k * ((1 - scoreA) - eb))
  return [newA, newB]
}

console.log('\n=== Chess.js — basic moves ===')
{
  const chess = new Chess()
  assert(chess.fen().includes('rnbqkbnr'), 'starts with standard FEN')
  const e4 = chess.move({ from: 'e2', to: 'e4' })
  assert(e4 !== null, 'legal opening e4')
  let illegal = null
  try { illegal = chess.move({ from: 'e2', to: 'e5' }) } catch { illegal = null }
  assert(illegal === null, 'illegal move rejected')
}

console.log('\n=== Chess.js — check & checkmate ===')
{
  const chess = new Chess()
  chess.clear()
  chess.put({ type: 'k', color: 'w' }, 'e1')
  chess.put({ type: 'k', color: 'b' }, 'e8')
  chess.put({ type: 'q', color: 'w' }, 'e4')
  chess.setTurn('b')
  assert(chess.isCheck(), 'detects check from queen on e4')
  assert(!chess.isCheckmate(), 'not checkmate when king can move')
}

console.log('\n=== Chess.js — fool\'s mate ===')
{
  const chess = new Chess()
  chess.move('f3')
  chess.move('e5')
  chess.move('g4')
  const m = chess.move('Qh4#')
  assert(m !== null, 'fools mate move succeeds')
  assert(chess.isCheckmate(), 'fools mate is checkmate')
  assert(chess.isGameOver(), 'game over after checkmate')
}

console.log('\n=== Chess.js — stalemate ===')
{
  const chess = new Chess()
  chess.clear()
  chess.put({ type: 'k', color: 'b' }, 'h8')
  chess.put({ type: 'k', color: 'w' }, 'g6')
  chess.put({ type: 'n', color: 'w' }, 'e7')
  chess.setTurn('b')
  assert(chess.isStalemate(), 'detects stalemate')
  assert(chess.isGameOver(), 'stalemate ends game')
  assert(!chess.isCheckmate(), 'stalemate is not checkmate')
}

console.log('\n=== Chess.js — draw by insufficient material ===')
{
  const chess = new Chess()
  chess.load('8/8/8/8/8/3K4/8/k7 w - - 0 1')
  assert(chess.isInsufficientMaterial(), 'K vs K is insufficient material')
  assert(chess.isDraw(), 'insufficient material is draw')
}

console.log('\n=== Chess.js — promotion (auto-queen) ===')
{
  const chess = new Chess()
  chess.load('8/P7/8/8/8/8/8/4K2k w - - 0 1')
  const promo = chess.move({ from: 'a7', to: 'a8', promotion: 'q' })
  assert(promo !== null, 'pawn promotion to queen')
  assert(chess.get('a8').type === 'q', 'promoted piece is queen')
}

console.log('\n=== Chess.js — castling ===')
{
  const chess = new Chess()
  chess.load('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  const castle = chess.move('O-O')
  assert(castle !== null, 'kingside castling legal')
}

console.log('\n=== Chess.js — en passant ===')
{
  const chess = new Chess()
  chess.move('e4')
  chess.move('a6')
  chess.move('e5')
  chess.move('d5')
  const ep = chess.move({ from: 'e5', to: 'd6' })
  assert(ep !== null, 'en passant capture legal')
  assert(ep.flags && ep.flags.includes('e'), 'en passant flag set')
}

console.log('\n=== Chess.js — edge: moving when not your turn ===')
{
  const chess = new Chess()
  chess.move('e4')
  chess.move('e5')
  let wrongTurn = false
  try { chess.move({ from: 'e2', to: 'e4' }); wrongTurn = true } catch { wrongTurn = false }
  assert(!wrongTurn, 'cannot move same piece twice in a row')
}

console.log('\n=== Chess.js — edge: moving into check ===')
{
  const chess = new Chess()
  chess.load('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P1q/PPPPP2P/RNBQKBNR w KQkq - 0 3')
  let intoCheck = null
  try { intoCheck = chess.move({ from: 'f1', to: 'e2' }) } catch { intoCheck = null }
  assert(intoCheck === null, 'cannot move exposing king to check')
}

console.log('\n=== ELO rating updates ===')
{
  const [wWin, lWin] = updateElo(200, 200, 1)
  assert(wWin > 200, 'winner gains rating when equal')
  assert(lWin < 200, 'loser loses rating when equal')
  const [drawA, drawB] = updateElo(200, 200, 0.5)
  assert(drawA === 200 && drawB === 200, 'equal ratings unchanged on draw')
  const [upsetWinner] = updateElo(100, 300, 1)
  assert(upsetWinner > 100, 'underdog gains more on upset win')
}

console.log('\n=== Game.jsx win detection logic ===')
{
  function detectResult(chess) {
    if (!chess.isGameOver()) return null
    let res = 'draw'
    if (chess.isCheckmate()) {
      const winner = chess.turn() === 'w' ? 'black' : 'white'
      res = winner
    }
    return res
  }
  const mate = new Chess()
  mate.move('f3')
  mate.move('e5')
  mate.move('g4')
  mate.move('Qh4#')
  assert(detectResult(mate) === 'black', 'checkmate assigns winner to non-turn color')

  const stale = new Chess()
  stale.clear()
  stale.put({ type: 'k', color: 'b' }, 'h8')
  stale.put({ type: 'k', color: 'w' }, 'g6')
  stale.put({ type: 'n', color: 'w' }, 'e7')
  stale.setTurn('b')
  assert(detectResult(stale) === 'draw', 'stalemate reported as draw')
}

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`)
process.exit(failed > 0 ? 1 : 0)
