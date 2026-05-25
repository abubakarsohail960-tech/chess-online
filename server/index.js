const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const https = require('https');

const app = express();
app.use(cors());

// Serve static React build when available
const clientBuildPath = path.join(__dirname, '../client/dist');

app.get('/auth/github', (req, res) => {
  if (!hasGitHubConfig()) {
    return res.status(500).send('GitHub OAuth is not configured on the server.')
  }
  const origin = String(req.query.origin || '')
  const state = createState(origin)
  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_CALLBACK_URL,
    scope: 'read:user user:email',
    state
  })
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`)
})

app.get('/auth/github/callback', async (req, res) => {
  if (!hasGitHubConfig()) {
    return res.status(500).send('GitHub OAuth is not configured on the server.')
  }

  const code = String(req.query.code || '')
  const state = String(req.query.state || '')
  const stateData = parseState(state)
  const openerOrigin = stateData && stateData.origin ? stateData.origin : ''

  if (!code || !openerOrigin) {
    return res.status(400).send('GitHub OAuth callback missing required parameters.')
  }

  try {
    const tokenResponse = await fetchJson('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code
      })
    })

    const tokenData = await tokenResponse.json()
    const accessToken = tokenData.access_token
    if (!accessToken) {
      return res.status(500).send('Failed to obtain GitHub access token.')
    }

    const userResponse = await fetchJson('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'ChessOnlineApp'
      }
    })

    const githubProfile = await userResponse.json()
    if (!githubProfile || !githubProfile.login) {
      return res.status(500).send('Failed to fetch GitHub profile information.')
    }

    const key = String(githubProfile.login).toLowerCase()
    let account = accounts.get(key)
    if (!account) {
      account = {
        id: makeRoomId(),
        username: githubProfile.login,
        name: githubProfile.name || githubProfile.login,
        rating: 200,
        friends: new Set(),
        githubId: githubProfile.id,
        githubLogin: githubProfile.login
      }
      accounts.set(key, account)
    } else {
      account.githubId = githubProfile.id
      account.githubLogin = githubProfile.login
      account.name = githubProfile.name || account.name
      accounts.set(key, account)
    }

    const token = createOAuthToken()
    oauthTokens.set(token, account)

    res.send(`<!DOCTYPE html>
<html>
  <body>
    <script>
      const token = ${JSON.stringify(token)}
      const openerOrigin = ${JSON.stringify(openerOrigin)}
      if (window.opener && openerOrigin) {
        window.opener.postMessage({ type: 'github_oauth', token }, openerOrigin)
        window.close()
      } else {
        document.body.textContent = 'GitHub login complete. You can close this window.'
      }
    </script>
  </body>
</html>`)
  } catch (error) {
    console.error('GitHub OAuth error:', error)
    res.status(500).send('GitHub OAuth failed.')
  }
})

const hasClientBuild = fs.existsSync(path.join(clientBuildPath, 'index.html'));
if (process.env.NODE_ENV === 'production' && hasClientBuild) {
  app.use(express.static(clientBuildPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
}

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// In-memory stores (replace with DB for production)
const users = new Map(); // socketId -> account object
const accounts = new Map(); // username -> account object (persistent-like)
const oauthTokens = new Map(); // temporary GitHub OAuth tokens -> account object
const rooms = new Map(); // roomId -> { players: [socketId,...], moves: [], started }
let waiting = null; // quick-match waiting socket id

function hasGitHubConfig() {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && process.env.GITHUB_CALLBACK_URL)
}

function createOAuthToken() {
  return crypto.randomBytes(24).toString('hex')
}

function createState(origin) {
  return Buffer.from(JSON.stringify({ origin }), 'utf8').toString('base64')
}

function parseState(state) {
  try {
    return JSON.parse(Buffer.from(String(state), 'base64').toString('utf8'))
  } catch {
    return null
  }
}

function fetchJson(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const opts = {
      method: options.method || 'GET',
      headers: options.headers || {}
    }
    const req = https.request(parsed, opts, (res) => {
      let raw = ''
      res.on('data', (chunk) => raw += chunk)
      res.on('end', () => {
        const result = {
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          text: async () => raw,
          json: async () => JSON.parse(raw)
        }
        resolve(result)
      })
    })
    req.on('error', reject)
    if (options.body) {
      req.write(options.body)
    }
    req.end()
  })
}

function ensureUser(socket) {
  if (!users.has(socket.id)) {
    // create a transient guest account tied to this socket
    users.set(socket.id, { id: socket.id, name: `Guest-${socket.id.slice(0,6)}`, rating: 200, friends: new Set(), username: null });
  }
  return users.get(socket.id);
}

function makeRoomId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
}

function updateElo(rA, rB, scoreA, k=32){
  const ea = 1 / (1 + Math.pow(10, (rB - rA)/400));
  const eb = 1 / (1 + Math.pow(10, (rA - rB)/400));
  const newA = Math.round(rA + k * (scoreA - ea));
  const newB = Math.round(rB + k * ((1 - scoreA) - eb));
  return [newA, newB];
}

io.on('connection', (socket) => {
  console.log('socket connected', socket.id);
  const profile = ensureUser(socket);
  socket.emit('profile', profile);

  // authentication: register and login via socket
  socket.on('register', ({ username, password }, cb) => {
    const key = String(username || '').toLowerCase();
    if (!username || !password) return cb && cb({ error: 'missing' });
    if (accounts.has(key)) return cb && cb({ error: 'exists' });
    const hash = bcrypt.hashSync(password, 8);
    const account = { id: makeRoomId(), username, name: username, passwordHash: hash, rating: 200, friends: new Set() };
    accounts.set(key, account);
    // associate with current socket
    users.set(socket.id, account);
    socket.emit('profile', account);
    cb && cb({ ok: true, profile: account });
  });

  socket.on('login', ({ username, password }, cb) => {
    const key = String(username || '').toLowerCase();
    const acc = accounts.get(key);
    if (!acc) return cb && cb({ error: 'not_found' });
    const ok = bcrypt.compareSync(password || '', acc.passwordHash || '');
    if (!ok) return cb && cb({ error: 'bad_password' });
    // associate with socket
    users.set(socket.id, acc);
    socket.emit('profile', acc);
    cb && cb({ ok: true, profile: acc });
  });

  socket.on('github_login', (token, cb) => {
    const acc = oauthTokens.get(token)
    if (!acc) return cb && cb({ error: 'invalid_token' })
    users.set(socket.id, acc)
    socket.emit('profile', acc)
    oauthTokens.delete(token)
    cb && cb({ ok: true, profile: acc })
  })

  socket.on('set_name', (name) => {
    profile.name = name || profile.name;
    users.set(socket.id, profile);
    socket.emit('profile', profile);
  });

  socket.on('create_room', (_, cb) => {
    const roomId = makeRoomId();
    rooms.set(roomId, { players: [socket.id], moves: [], started: false });
    socket.join(roomId);
    cb && cb({ roomId });
  });

  socket.on('join_room', (roomId, cb) => {
    const room = rooms.get(roomId);
    if (!room) return cb && cb({ error: 'not_found' });
    if (room.players.length >= 2) return cb && cb({ error: 'full' });
    room.players.push(socket.id);
    socket.join(roomId);
    io.to(roomId).emit('room_update', { roomId, players: room.players });
    cb && cb({ ok: true, roomId });
  });

  socket.on('quick_match', () => {
    if (waiting && waiting !== socket.id) {
      const roomId = makeRoomId();
      rooms.set(roomId, { players: [waiting, socket.id], moves: [], started: true });
      const s1 = io.sockets.sockets.get(waiting);
      if (s1) s1.join(roomId);
      socket.join(roomId);
      io.to(roomId).emit('paired', { roomId, players: [waiting, socket.id] });
      waiting = null;
    } else {
      waiting = socket.id;
      socket.emit('waiting');
    }
  });

  socket.on('move', ({ room, move }) => {
    const r = rooms.get(room);
    if (r) {
      r.moves.push(move);
      socket.to(room).emit('move', { from: socket.id, move });
    }
  });

  socket.on('game_over', ({ room, result }) => {
    // result: 'white' | 'black' | 'draw'
    const r = rooms.get(room);
    if (!r || r.players.length < 2) return;
    const [p1, p2] = r.players;
    const u1 = users.get(p1);
    const u2 = users.get(p2);
    if (!u1 || !u2) return;
    let score1 = 0.5;
    if (result === 'white') score1 = 1;
    if (result === 'black') score1 = 0;
    // assign depending on color; for simplicity assume p1=white
    const [new1, new2] = updateElo(u1.rating, u2.rating, score1);
    const delta1 = new1 - u1.rating;
    const delta2 = new2 - u2.rating;
    const old1 = u1.rating; const old2 = u2.rating;
    u1.rating = new1; u2.rating = new2;
    io.to(room).emit('rating_update', { [p1]: u1.rating, [p2]: u2.rating });
    // send a richer game result including winner and rating deltas
    const winnerSocketId = result === 'white' ? p1 : (result === 'black' ? p2 : null);
    io.to(room).emit('game_result', {
      result,
      winner: winnerSocketId,
      ratings: {
        [p1]: { old: old1, new: new1, delta: delta1 },
        [p2]: { old: old2, new: new2, delta: delta2 }
      }
    });
  });

  socket.on('add_friend', (friendId, cb) => {
    const u = users.get(socket.id);
    if (!u) return cb && cb({ error: 'no_user' });
    u.friends.add(friendId);
    cb && cb({ ok: true });
  });

  socket.on('get_profile', (id, cb) => {
    const p = users.get(id) || null;
    cb && cb(p);
  });

  socket.on('disconnect', () => {
    if (waiting === socket.id) waiting = null;
    socket.rooms.forEach((r) => {
      if (r !== socket.id) io.to(r).emit('opponent-left');
    });
    users.delete(socket.id);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
