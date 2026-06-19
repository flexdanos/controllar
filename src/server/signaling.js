// Signaling server.
//
// WebRTC peers can't find each other on their own — they first need to swap a
// few small text messages: an "offer", an "answer", and "ICE candidates"
// (possible network addresses). This tiny server is just a relay/post-office
// for those messages. It never sees the actual screen video — that flows
// directly peer-to-peer once the connection is established.
//
// It binds to 0.0.0.0 so it works BOTH ways:
//   - same machine:   ws://localhost:3000
//   - same Wi-Fi:     ws://<this-machine-ip>:3000   (from the other PC)
//
// Run it with:  npm run signal

const { WebSocketServer } = require('ws');
const os = require('os');

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

const wss = new WebSocketServer({ host: '0.0.0.0', port: PORT });

// rooms: Map<roomCode, Set<socket>>
const rooms = new Map();

function send(socket, msg) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

// Relay a message to everyone in the room EXCEPT the sender.
function broadcastToPeers(room, sender, msg) {
  const peers = rooms.get(room);
  if (!peers) return;
  for (const peer of peers) {
    if (peer !== sender) send(peer, msg);
  }
}

wss.on('connection', (socket) => {
  socket.room = null;

  socket.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return; // ignore malformed
    }

    if (msg.type === 'join') {
      const room = String(msg.room || '').trim();
      if (!room) return;

      socket.room = room;
      if (!rooms.has(room)) rooms.set(room, new Set());
      const peers = rooms.get(room);
      peers.add(socket);

      console.log(`[join] room "${room}" now has ${peers.size} peer(s)`);

      // Tell the others someone joined. The host uses this as the cue to
      // create its WebRTC offer (it now knows a controller is present).
      broadcastToPeers(room, socket, { type: 'peer-joined' });
      return;
    }

    // Everything else (offer / answer / ice) is just relayed to the peer.
    if (socket.room) {
      broadcastToPeers(socket.room, socket, msg);
    }
  });

  socket.on('close', () => {
    const room = socket.room;
    if (room && rooms.has(room)) {
      const peers = rooms.get(room);
      peers.delete(socket);
      broadcastToPeers(room, socket, { type: 'peer-left' });
      if (peers.size === 0) rooms.delete(room);
      console.log(`[leave] room "${room}" now has ${peers.size} peer(s)`);
    }
  });
});

// Print the addresses you can connect to, to make LAN testing easy.
function printAddresses() {
  console.log(`\nSignaling server listening on port ${PORT}`);
  console.log(`  This machine:   ws://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`  On your Wi-Fi:  ws://${net.address}:${PORT}   (use this from the other PC)`);
      }
    }
  }
  console.log('');
}

printAddresses();
