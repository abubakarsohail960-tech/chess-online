import React, { useEffect, useState } from 'react'
import io from 'socket.io-client'
import Game from './Game'

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000')
let socket = null

export default function App() {
  const [status, setStatus] = useState('disconnected')
  const [room, setRoom] = useState(null)
  const [color, setColor] = useState('white')
  const [profile, setProfile] = useState(null)
  const [displayName, setDisplayName] = useState('')
  const [authUsername, setAuthUsername] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authMode, setAuthMode] = useState('login')
  const [view, setView] = useState('lobby')
  const [friendId, setFriendId] = useState('')

  useEffect(() => {
    return () => { if (socket) socket.disconnect() }
  }, [])

  useEffect(() => {
    const handleOAuthMessage = (event) => {
      if (!event.data || event.data.type !== 'github_oauth') return
      if (event.origin !== new URL(SOCKET_URL).origin) return
      if (event.data.token) {
        handleGitHubOAuth(event.data.token)
      }
    }

    window.addEventListener('message', handleOAuthMessage)
    return () => window.removeEventListener('message', handleOAuthMessage)
  }, [])

  function connect() {
    socket = io(SOCKET_URL)
    socket.on('connect', () => setStatus('connected'))
    socket.on('profile', (p) => setProfile(p))
    socket.on('waiting', () => setStatus('waiting for opponent'))
    socket.on('paired', (p) => { setStatus('paired'); setRoom(p.roomId || p.room); setView('game') })
    socket.on('room_update', (r) => { setRoom(r.roomId) })
    socket.on('opponent-left', () => setStatus('opponent left'))
  }

  function setName(){
    if (!socket) connect();
    socket.emit('set_name', displayName)
  }

  function authAction(){
    if (!socket) connect();
    if (authMode === 'register'){
      socket.emit('register', { username: authUsername, password: authPassword }, (res)=>{
        if (res && res.ok) alert('Registered'); else alert('Register failed: ' + (res && res.error))
      })
    } else {
      socket.emit('login', { username: authUsername, password: authPassword }, (res)=>{
        if (res && res.ok) alert('Logged in'); else alert('Login failed: ' + (res && res.error))
      })
    }
  }

  function ensureSocket(callback) {
    if (socket && socket.connected) {
      callback()
      return
    }
    connect()
    socket.once('connect', callback)
  }

  function handleGitHubOAuth(token) {
    ensureSocket(() => {
      socket.emit('github_login', token, (res) => {
        if (res && res.ok) alert('GitHub login successful')
        else alert('GitHub login failed: ' + (res && res.error))
      })
    })
  }

  function loginWithGitHub() {
    const authUrl = `${SOCKET_URL}/auth/github?origin=${encodeURIComponent(window.location.origin)}`
    window.open(authUrl, 'github-oauth', 'width=600,height=700')
  }

  function quickMatch() {
    if (!socket) connect();
    socket.emit('quick_match')
  }

  function createRoom(){
    if (!socket) connect();
    socket.emit('create_room', null, (res) => {
      if (res && res.roomId) { setRoom(res.roomId); setView('game') }
    })
  }

  function joinRoom(id){
    if (!socket) connect();
    socket.emit('join_room', id, (res) => {
      if (res && res.ok) { setRoom(id); setView('game') }
      else alert('Could not join room: ' + (res && res.error))
    })
  }

  function addFriend(){
    if (!socket) return;
    socket.emit('add_friend', friendId, (res) => {
      if (res && res.ok) alert('Friend added')
      else alert('Failed')
    })
  }

  function leaveGame(){
    setRoom(null); setView('lobby')
  }

  return (
    <div style={{ padding: 20, fontFamily: 'sans-serif' }}>
      <h1>Chess Online</h1>
      <div>Status: {status}</div>
      {profile && <div>Player: {profile.name} — Rating: {profile.rating}</div>}
      {view === 'lobby' && (
        <div style={{ marginTop: 12 }}>
          <div style={{ marginBottom: 8 }}>
            <input placeholder="Your display name" value={displayName} onChange={e=>setDisplayName(e.target.value)} />
            <button onClick={setName}>Set name</button>
          </div>
          <div style={{ marginTop:8, padding:8, border:'1px solid #ddd', borderRadius:6 }}>
            <div style={{ marginBottom:6 }}><strong>Login / Register</strong></div>
            <div style={{ display:'flex', gap:8 }}>
              <input placeholder="username" value={authUsername} onChange={e=>setAuthUsername(e.target.value)} />
              <input placeholder="password" type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} />
              <select value={authMode} onChange={e=>setAuthMode(e.target.value)}>
                <option value="login">Login</option>
                <option value="register">Register</option>
              </select>
              <button onClick={authAction}>{authMode === 'register' ? 'Register' : 'Login'}</button>
              <button onClick={loginWithGitHub}>Login with GitHub</button>
            </div>
          </div>
          <button onClick={connect}>Connect</button>
          <button onClick={quickMatch}>Quick Match</button>
          <button onClick={createRoom}>Create Room</button>
          <div style={{ marginTop: 8 }}>
            <input placeholder="Room ID to join" onChange={e=>setRoom(e.target.value)} />
            <button onClick={()=>joinRoom(room)}>Join Room</button>
          </div>
          <div style={{ marginTop: 8 }}>
            <input placeholder="Friend socket id" value={friendId} onChange={e=>setFriendId(e.target.value)} />
            <button onClick={addFriend}>Add Friend</button>
          </div>
        </div>
      )}
      {view === 'game' && room && (
        <Game socket={socket} room={room} color={color} onLeave={leaveGame} profile={profile} />
      )}
    </div>
  )
}
