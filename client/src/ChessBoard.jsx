import React, { useState } from 'react'

export default function ChessBoard({ moves, onSendMove }) {
  const [input, setInput] = useState('')

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ width: 320, height: 320, background: '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Board placeholder</div>
      <div style={{ marginTop: 10 }}>
        <input value={input} onChange={e => setInput(e.target.value)} placeholder="e2e4" />
        <button onClick={() => { onSendMove(input); setInput('') }}>Send move</button>
      </div>
      <div style={{ marginTop: 10 }}>
        <strong>Moves</strong>
        <ul>
          {moves.map((m, i) => (
            <li key={i}>{JSON.stringify(m)}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}
