// Renderer — handles BOTH roles:
//   Host:       captures this screen and sends it over WebRTC.
//   Controller: receives and displays the host's screen.
//
// The flow (WebRTC "perfect-negotiation"-lite):
//   1. Both sides connect to the signaling server and join the same room.
//   2. When the Controller joins, the server tells the Host ("peer-joined").
//   3. Host creates an OFFER, sends it through signaling.
//   4. Controller replies with an ANSWER.
//   5. Both trade ICE candidates (network paths) until media flows directly.

// --- UI elements ---
const homeView = document.getElementById('home');
const sessionView = document.getElementById('session');
const serverUrlInput = document.getElementById('serverUrl');
const roomCodeInput = document.getElementById('roomCode');
const hostBtn = document.getElementById('hostBtn');
const controllerBtn = document.getElementById('controllerBtn');
const hangupBtn = document.getElementById('hangupBtn');
const roleLabel = document.getElementById('role');
const status = document.getElementById('status');
const video = document.getElementById('screen');
const hostNote = document.getElementById('hostNote');

// --- Connection config ---
// STUN helps peers discover their public-facing addresses. On a pure LAN it's
// not strictly required (local "host" candidates work), but it's harmless and
// becomes essential when we go over the internet later.
const rtcConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

let ws = null;
let pc = null;
let localStream = null;
let role = null; // 'host' | 'controller'

function setStatus(text) {
  status.textContent = text;
}

function showSession() {
  homeView.classList.add('hidden');
  sessionView.classList.remove('hidden');
}

function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

// Build the RTCPeerConnection and wire the events common to both roles.
function createPeerConnection() {
  pc = new RTCPeerConnection(rtcConfig);

  // Each discovered network path is sent to the peer via signaling.
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      send({ type: 'ice', candidate: event.candidate });
    }
  };

  pc.onconnectionstatechange = () => {
    setStatus('connection: ' + pc.connectionState);
  };

  // Controller side: incoming video track → show it.
  pc.ontrack = (event) => {
    video.srcObject = event.streams[0];
    setStatus('receiving screen');
  };

  return pc;
}

// --- HOST ---
async function startHost() {
  role = 'host';
  roleLabel.textContent = 'HOST';
  hostNote.classList.remove('hidden');
  video.muted = true; // we're showing our own screen
  connectSignaling();

  try {
    localStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: false,
    });
    // Preview our own screen locally too.
    video.srcObject = localStream;
    setStatus('screen ready — waiting for a controller to join…');
  } catch (err) {
    setStatus('screen capture failed: ' + err.message);
  }
}

// --- CONTROLLER ---
function startController() {
  role = 'controller';
  roleLabel.textContent = 'CONTROLLER';
  connectSignaling();
  setStatus('waiting for host…');
}

// --- Signaling wiring ---
function connectSignaling() {
  showSession();
  const url = serverUrlInput.value.trim();
  const room = roomCodeInput.value.trim();

  ws = new WebSocket(url);

  ws.onopen = () => {
    setStatus('connected to signaling — joining room ' + room);
    send({ type: 'join', room });
  };

  ws.onerror = () => setStatus('signaling error — is the server running?');
  ws.onclose = () => setStatus('signaling closed');

  ws.onmessage = async (event) => {
    const msg = JSON.parse(event.data);

    switch (msg.type) {
      case 'peer-joined':
        // Only the host reacts: a controller is here, so make the offer.
        if (role === 'host') await makeOffer();
        break;

      case 'offer':
        if (role === 'controller') await handleOffer(msg.sdp);
        break;

      case 'answer':
        if (role === 'host') await pc.setRemoteDescription(msg.sdp);
        break;

      case 'ice':
        try {
          if (pc) await pc.addIceCandidate(msg.candidate);
        } catch (err) {
          console.warn('addIceCandidate failed', err);
        }
        break;

      case 'peer-left':
        setStatus('the other side disconnected');
        break;
    }
  };
}

async function makeOffer() {
  createPeerConnection();
  // Attach our screen track(s) so they get sent to the controller.
  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  send({ type: 'offer', sdp: pc.localDescription });
  setStatus('offer sent — negotiating…');
}

async function handleOffer(sdp) {
  createPeerConnection();
  await pc.setRemoteDescription(sdp);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  send({ type: 'answer', sdp: pc.localDescription });
  setStatus('answer sent — negotiating…');
}

function hangup() {
  if (pc) { pc.close(); pc = null; }
  if (ws) { ws.close(); ws = null; }
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  video.srcObject = null;
  sessionView.classList.add('hidden');
  homeView.classList.remove('hidden');
  hostNote.classList.add('hidden');
}

hostBtn.addEventListener('click', startHost);
controllerBtn.addEventListener('click', startController);
hangupBtn.addEventListener('click', hangup);
