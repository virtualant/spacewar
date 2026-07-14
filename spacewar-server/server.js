// ─── Spacewar Server ──────────────────────────────────────────────────────────
const http  = require('http');
const path  = require('path');
const fs    = require('fs');
const { WebSocketServer } = require('ws');

const ROOM_CFG = require('./config/rooms');
const Room     = require('./game/Room');

const CLIENT_DIR = path.join(__dirname, '..', 'spacewar-client');
const PORT       = process.env.PORT || 3000;

const MIME = {
  '.html':'text/html', '.js':'application/javascript', '.css':'text/css',
  '.png':'image/png',  '.jpg':'image/jpeg', '.ico':'image/x-icon',
};

const httpServer = http.createServer((req, res) => {
  let filePath = path.join(CLIENT_DIR, req.url === '/' ? '/index.html' : req.url);
  const ext    = path.extname(filePath);
  if (!ext) filePath += '.html';
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
});

// Single room
const room = new Room(ROOM_CFG);

const wss = new WebSocketServer({ server: httpServer });
let _pid = 0;

wss.on('connection', (ws) => {
  const pid = 'p' + (_pid++);
  let joined = false;

  function send(msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }

  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'join': {
        const name = String(msg.name||'Guest').trim().slice(0,20)||'Guest';
        joined = true;
        room.addPlayer(pid, ws, name);
        break;
      }
      case 'pickShip': {
        if (joined) room.handlePickShip(pid, msg.shipType);
        break;
      }
      case 'input': {
        if (joined) room.handleInput(pid, msg.input);
        break;
      }
    }
  });

  ws.on('close', () => { if (joined) room.removePlayer(pid); });
  ws.on('error', () => { if (joined) room.removePlayer(pid); });
});

httpServer.listen(PORT, () => {
  console.log(`Spacewar server on port ${PORT}`);
});
