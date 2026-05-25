import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'

export default function Game({ socket, room, color, onLeave, profile }) {
  const chessRef = useRef(null)
  const [fen, setFen] = useState('start')
  const [status, setStatus] = useState('playing')
  const [opponentRating, setOpponentRating] = useState(null)
  const [gameResult, setGameResult] = useState(null)
  const [playerRatings, setPlayerRatings] = useState({})
  const [eloAnim, setEloAnim] = useState([])

  useEffect(() => {
    chessRef.current = new Chess()
    setFen(chessRef.current.fen())
  }, [])

  useEffect(() => {
    if (!socket) return
    socket.on('move', ({ move }) => {
      try {
        chessRef.current.move(move)
        setFen(chessRef.current.fen())
      } catch (e) { }
    })
    socket.on('rating_update', (r) => {
      // r: { socketId: rating }
      setPlayerRatings(prev => ({ ...prev, ...r }))
      const other = Object.keys(r).find(k => k !== socket.id)
      if (other) setOpponentRating(r[other])
    })
    socket.on('game_result', (res) => {
      // res: { result, winner, ratings: { socketId: {old,new,delta} } }
      setGameResult(res)
      setStatus('finished')
      // small visual update: update opponent rating if present
      const other = Object.keys(res.ratings).find(k => k !== socket.id)
      if (other) setOpponentRating(res.ratings[other].new)
      // update player ratings state
      const flat = {}
      Object.entries(res.ratings).forEach(([id,info]) => { flat[id] = info.new })
      setPlayerRatings(prev => ({ ...prev, ...flat }))
      // prepare ELO animation cues
      const anims = Object.entries(res.ratings).map(([id,info]) => ({ id, delta: info.delta }))
      setEloAnim(anims)
      // clear animations after 3s
      setTimeout(()=> setEloAnim([]), 3000)
    })
    return () => {
      socket.off('move')
      socket.off('rating_update')
      socket.off('game_result')
    }
  }, [socket])

  function onDrop(sourceSquare, targetSquare) {
    if (status === 'finished') return false
    const move = { from: sourceSquare, to: targetSquare, promotion: 'q' }
    let result = null
    try { result = chessRef.current.move(move) } catch { return false }
    if (result) {
      setFen(chessRef.current.fen())
      socket.emit('move', { room, move })
      if (chessRef.current.isGameOver()) {
        let res = 'draw'
        if (chessRef.current.isCheckmate()) {
          const winner = chessRef.current.turn() === 'w' ? 'black' : 'white'
          res = winner
        }
        setStatus('finished')
        socket.emit('game_over', { room, result: res })
      }
    }
    return !!result
  }

  // simple confetti squares
  const Confetti = () => {
    if (!gameResult) return null
    const winner = gameResult.winner
    // if draw, show neutral
    const text = gameResult.result === 'draw' ? 'Draw' : (winner === socket.id ? 'You win!' : 'You lose')
    return (
      <div style={overlayStyle}>
        <div style={modalStyle}>
          <h1 style={{ margin: 0 }}>{text}</h1>
          <div style={{ marginTop: 8 }}>
            {Object.entries(gameResult.ratings).map(([id, info]) => (
              <div key={id} style={{ marginTop: 6 }}>
                <strong>{id === socket.id ? 'You' : 'Opponent'}</strong>: {info.new} <span style={{ color: info.delta>=0 ? '#0a0' : '#a00', marginLeft:8 }}>{info.delta>=0 ? `+${info.delta}` : info.delta}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <button onClick={onLeave}>Back to lobby</button>
          </div>
        </div>
        <div style={confettiContainerStyle}>
          {Array.from({length: 30}).map((_,i) => (
            <div key={i} style={{...confettiStyle, left: `${(i*13)%100}%`, animationDelay: `${(i%5)*0.1}s`, background: confettiColor(i)}} />
          ))}
        </div>
      </div>
    )
  }

  function renderRating(id){
    const val = playerRatings[id] ?? (profile && id === socket.id ? profile.rating : null) ?? '—'
    const anim = eloAnim.find(a => a.id === id)
    return (
      <div style={{ position:'relative' }}>
        <div>{val}</div>
        {anim && (
          <div style={{ position:'absolute', right:-40, top:-6 }}>
            <EloBubble delta={anim.delta} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 20 }}>
        <div>
          <Chessboard position={fen} onPieceDrop={onDrop} boardOrientation={color === 'black' ? 'black' : 'white'} customBoardStyle={{boxShadow: '0 5px 15px rgba(0,0,0,0.2)'}} />
        </div>
        <div>
          <div><strong>Status:</strong> {status}</div>
          <div><strong>Your color:</strong> {color}</div>
          <div style={{ marginTop:8 }}><strong>Your rating:</strong> {renderRating(socket.id)}</div>
          <div style={{ marginTop:8 }}><strong>Opponent rating:</strong> {renderRating(Object.keys(playerRatings).find(k=>k!==socket.id) || 'opponent')}</div>
          <button onClick={onLeave}>Leave</button>
        </div>
      </div>
      {gameResult && <Confetti />}
    </div>
  )
}

function EloBubble({ delta }){
  const sign = delta >= 0 ? '+' : ''
  const color = delta >= 0 ? '#0a0' : '#a00'
  const style = { background: color, color:'#fff', padding:'6px 10px', borderRadius:20, transform:'translateY(0)', animation:'rise 1.2s ease-out forwards' }
  return <div style={style}>{sign}{delta}</div>
}

 // add keyframes for rise animation
const styleAnim = document.createElement('style')
styleAnim.innerHTML = `@keyframes rise { 0% { transform: translateY(0); opacity:1 } 100% { transform: translateY(-40px); opacity:0 } }`;
document.head.appendChild(styleAnim)

const overlayStyle = {
  position: 'fixed', left:0, top:0, right:0, bottom:0, display:'flex', alignItems:'center', justifyContent:'center', pointerEvents:'auto'
}
const modalStyle = { background:'rgba(255,255,255,0.95)', padding: 24, borderRadius: 8, textAlign:'center', boxShadow:'0 8px 30px rgba(0,0,0,0.25)'}
const confettiContainerStyle = { position:'absolute', left:0, right:0, top:0, bottom:0, overflow:'hidden', pointerEvents:'none' }
const confettiStyle = { position:'absolute', top: '-10%', width: 10, height: 18, opacity: 0.9, transform: 'rotate(15deg)', animation: 'fall 1.6s linear infinite' }
function confettiColor(i){ const cols = ['#ff4d4f','#ffa940','#ffec3d','#73d13d','#40a9ff','#9254de']; return cols[i%cols.length] }

// keyframes via style tag injection (simple approach)
const styleEl = document.createElement('style')
styleEl.innerHTML = `@keyframes fall {0% { transform: translateY(-10vh) rotate(0deg);} 100% { transform: translateY(110vh) rotate(360deg);} }`;
document.head.appendChild(styleEl)
