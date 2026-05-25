# Chess Online (minimal scaffold)

This repository contains a minimal scaffold for a Node.js + React + Socket.IO chess demo.

Quick start

1. Open two terminals.
2. Start the server:

```bash
cd server
npm install
npm start
```

3. Start the client:

```bash
cd client
npm install
npm run dev
```

4. Open the client URL printed by Vite (usually http://localhost:5173) in two browser windows to pair two players.

Notes
- This is a demo scaffold: the client shows a placeholder board and lets you send textual moves.
- The server pairs two connected clients into a room and forwards `move` events between them.
- New features added:
	- Full chess rules via `chess.js` on the client.
	- Chessboard UI using `react-chessboard` with piece movement and simple animations.
	- Rooms: create and join rooms by ID, or use quick match.
	- Basic ELO rating tracking and updates after games (in-memory).
	- Simple friends list (in-memory) by socket id.

Notes on installing after changes:
- After pulling changes run `npm install` in `client` to add new dependencies (`chess.js`, `react-chessboard`).

## Deploying as a website

To make this accessible on the internet, you need a public host. Here are the recommended free/easy paths:

### Option 1 — Deploy with Railway (recommended)

1. Push this repo to GitHub.
2. Go to https://railway.app and create a new project.
3. Choose "Deploy from GitHub" and connect this repository.
4. Railway will detect the `Dockerfile` and build the app.
5. After deployment, you will get a public URL like `https://your-project.up.railway.app`.

### Option 2 — Deploy with Render using Docker

1. Push this repo to GitHub.
2. Create a new Web Service on https://render.com.
3. Connect your repository.
4. Use the default Docker deployment.
5. Render will build the Docker image and give you a public URL.

### Option 3 — Local production build

To test the production site locally:

```bash
npm install
npm run build
cd server
npm install
NODE_ENV=production npm start
```

Then open:

```text
http://localhost:4000
```

## GitHub Login

This project now supports GitHub OAuth login in addition to local username/password authentication.

1. Create a GitHub OAuth App at https://github.com/settings/applications/new
   - Application name: Chess Online
   - Homepage URL: `http://localhost:4000`
   - Authorization callback URL: `http://localhost:4000/auth/github/callback`
2. Set these environment variables before starting the server:

```bash
set GITHUB_CLIENT_ID=your_client_id
set GITHUB_CLIENT_SECRET=your_client_secret
set GITHUB_CALLBACK_URL=http://localhost:4000/auth/github/callback
```

3. Start the server and client as normal.
4. In the client lobby, click **Login with GitHub** and complete the GitHub authorization flow.

### Notes for Google

- Google can only index a public website. After you publish the app and get a public URL, submit that URL to Google Search Console.
- If you want a domain name, buy one and point it to the host.

### What this repo now supports

- Root `package.json` with workspaces for `client` and `server`.
- `Dockerfile` at the repo root for container-based deployment.
- Production server serving the built React app when `NODE_ENV=production`.
- Use `http://localhost:5173` for local dev and `http://localhost:4000` for production.
