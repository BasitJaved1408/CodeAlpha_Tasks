document.addEventListener('DOMContentLoaded', () => {
  const socket = io();
  
  // DOM
  const setupScreen = document.getElementById('setup-screen');
  const appScreen = document.getElementById('app-screen');
  const authForm = document.getElementById('auth-form');
  const loginSection = document.getElementById('login-section');
  const joinSection = document.getElementById('join-section');
  const displayUser = document.getElementById('display-user');
  const toastEl = document.getElementById('toast');
  const videoGrid = document.getElementById('video-grid');
  const localVideo = document.getElementById('local-video');
  const localUserName = document.getElementById('local-user-name');
  const participantsList = document.getElementById('participants-list');
  
  // Controls
  const toggleVideoBtn = document.getElementById('toggle-video');
  const toggleAudioBtn = document.getElementById('toggle-audio');
  const toggleScreenBtn = document.getElementById('toggle-screen');
  const toggleWhiteboardBtn = document.getElementById('toggle-whiteboard');
  
  // Whiteboard
  const whiteboardContainer = document.getElementById('whiteboard-container');
  const canvas = document.getElementById('whiteboard');
  const ctx = canvas.getContext('2d');
  
  // State
  let token = null;
  let username = null;
  let currentRoom = null;
  let isLoginMode = true;
  let localStream = null;
  let screenStream = null;
  const peers = {}; // id -> RTCPeerConnection

  // Config
  const rtcConfig = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 3000);
  }

  // --- AUTH & SETUP ---
  document.getElementById('switch-mode').addEventListener('click', (e) => {
    e.preventDefault();
    isLoginMode = !isLoginMode;
    document.getElementById('auth-btn').textContent = isLoginMode ? 'Login' : 'Register';
    e.target.textContent = isLoginMode ? 'Register instead' : 'Login instead';
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = document.getElementById('username').value;
    const p = document.getElementById('password').value;
    const endpoint = isLoginMode ? '/api/login' : '/api/register';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: u, password: p })
      });
      const data = await res.json();

      if (res.ok) {
        if (isLoginMode) {
          token = data.token;
          username = data.username;
          loginSection.style.display = 'none';
          joinSection.style.display = 'block';
          displayUser.textContent = username;
          localUserName.textContent = username;
          showToast('Logged in');
        } else {
          showToast('Registered. Please login.');
          document.getElementById('switch-mode').click();
        }
      } else {
        showToast(data.error);
      }
    } catch (err) {
      showToast('Error');
    }
  });

  document.getElementById('logout-btn').addEventListener('click', () => {
    token = null; username = null;
    joinSection.style.display = 'none';
    loginSection.style.display = 'block';
  });

  document.getElementById('join-btn').addEventListener('click', async () => {
    const roomId = document.getElementById('room-id').value;
    if (!roomId) return showToast('Enter room ID');
    
    currentRoom = roomId;
    document.getElementById('current-room').textContent = currentRoom;
    setupScreen.classList.remove('active');
    appScreen.classList.add('active');

    await startLocalStream();
    socket.emit('join_room', { roomId, username });
    updateParticipantList(socket.id, username);
  });

  document.getElementById('leave-btn').addEventListener('click', () => {
    window.location.reload(); // Simple way to clean up WebRTC
  });

  // --- WEBRTC ---
  async function startLocalStream() {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localVideo.srcObject = localStream;
    } catch (err) {
      showToast('Camera/Mic access denied');
    }
  }

  function createPeerConnection(targetId, targetUsername) {
    const pc = new RTCPeerConnection(rtcConfig);
    peers[targetId] = pc;

    if (localStream) {
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('ice_candidate', { target: targetId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      addRemoteVideo(targetId, targetUsername, e.streams[0]);
    };

    return pc;
  }

  function addRemoteVideo(id, name, stream) {
    if (document.getElementById(`video-${id}`)) return; // Already exists
    const div = document.createElement('div');
    div.className = 'video-wrapper';
    div.id = `wrapper-${id}`;
    div.innerHTML = `
      <video id="video-${id}" autoplay playsinline></video>
      <span class="user-label">${name}</span>
    `;
    videoGrid.appendChild(div);
    document.getElementById(`video-${id}`).srcObject = stream;
  }

  function removeRemoteVideo(id) {
    const el = document.getElementById(`wrapper-${id}`);
    if (el) el.remove();
  }

  // --- SOCKET SIGNALING ---
  socket.on('user_joined', async ({ id, username: uname }) => {
    showToast(`${uname} joined`);
    updateParticipantList(id, uname);
    
    const pc = createPeerConnection(id, uname);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('offer', { target: id, sdp: pc.localDescription });
  });

  socket.on('all_users', (users) => {
    users.forEach(u => updateParticipantList(u.id, u.username));
  });

  socket.on('offer', async (data) => {
    const pc = createPeerConnection(data.caller, data.username);
    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('answer', { target: data.caller, sdp: pc.localDescription });
  });

  socket.on('answer', async (data) => {
    const pc = peers[data.caller];
    if (pc) await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
  });

  socket.on('ice_candidate', async (data) => {
    const pc = peers[data.caller];
    if (pc) await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
  });

  socket.on('user_left', ({ id, username: uname }) => {
    showToast(`${uname} left`);
    if (peers[id]) {
      peers[id].close();
      delete peers[id];
    }
    removeRemoteVideo(id);
    const li = document.getElementById(`part-${id}`);
    if (li) li.remove();
  });

  function updateParticipantList(id, name) {
    if (document.getElementById(`part-${id}`)) return;
    const li = document.createElement('li');
    li.id = `part-${id}`;
    li.innerHTML = `<i class="fas fa-user-circle"></i> ${name}`;
    participantsList.appendChild(li);
  }

  // --- MEDIA CONTROLS ---
  toggleVideoBtn.addEventListener('click', () => {
    const track = localStream.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      toggleVideoBtn.classList.toggle('active', track.enabled);
      toggleVideoBtn.innerHTML = track.enabled ? '<i class="fas fa-video"></i>' : '<i class="fas fa-video-slash"></i>';
    }
  });

  toggleAudioBtn.addEventListener('click', () => {
    const track = localStream.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      toggleAudioBtn.classList.toggle('active', track.enabled);
      toggleAudioBtn.innerHTML = track.enabled ? '<i class="fas fa-microphone"></i>' : '<i class="fas fa-microphone-slash"></i>';
    }
  });

  toggleScreenBtn.addEventListener('click', async () => {
    if (!screenStream) {
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = screenStream.getVideoTracks()[0];
        
        // Replace track in all peer connections
        Object.values(peers).forEach(pc => {
          const sender = pc.getSenders().find(s => s.track.kind === 'video');
          if (sender) sender.replaceTrack(screenTrack);
        });
        localVideo.srcObject = screenStream;
        toggleScreenBtn.classList.add('active');

        screenTrack.onended = () => { stopScreenShare(); };
      } catch (err) {
        showToast('Screen sharing failed');
      }
    } else {
      stopScreenShare();
    }
  });

  function stopScreenShare() {
    screenStream.getTracks().forEach(t => t.stop());
    screenStream = null;
    const videoTrack = localStream.getVideoTracks()[0];
    Object.values(peers).forEach(pc => {
      const sender = pc.getSenders().find(s => s.track.kind === 'video');
      if (sender) sender.replaceTrack(videoTrack);
    });
    localVideo.srcObject = localStream;
    toggleScreenBtn.classList.remove('active');
  }

  // --- WHITEBOARD ---
  let isDrawing = false;
  
  function resizeCanvas() {
    canvas.width = whiteboardContainer.clientWidth;
    canvas.height = whiteboardContainer.clientHeight - 40;
  }
  
  toggleWhiteboardBtn.addEventListener('click', () => {
    whiteboardContainer.classList.toggle('whiteboard-hidden');
    if (!whiteboardContainer.classList.contains('whiteboard-hidden')) {
      resizeCanvas();
    }
  });
  
  document.getElementById('wb-close').addEventListener('click', () => {
    whiteboardContainer.classList.add('whiteboard-hidden');
  });

  canvas.addEventListener('mousedown', (e) => {
    isDrawing = true;
    draw(e.offsetX, e.offsetY, false, true);
  });
  canvas.addEventListener('mousemove', (e) => {
    if (isDrawing) draw(e.offsetX, e.offsetY, true, true);
  });
  canvas.addEventListener('mouseup', () => isDrawing = false);
  canvas.addEventListener('mouseout', () => isDrawing = false);

  function draw(x, y, isDrawingMove, emit) {
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'black';

    if (!isDrawingMove) {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    if (emit) {
      socket.emit('draw', { x, y, isDrawingMove, roomId: currentRoom });
    }
  }

  socket.on('draw', (data) => {
    draw(data.x, data.y, data.isDrawingMove, false);
  });

  document.getElementById('wb-clear').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    socket.emit('clear_board', currentRoom);
  });

  socket.on('clear_board', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  });

  // --- FILE SHARING ---
  const fileInput = document.getElementById('file-input');
  const fileList = document.getElementById('file-list');

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) return showToast('File too large (max 10MB)');

    const reader = new FileReader();
    reader.onload = (ev) => {
      socket.emit('file_share', {
        roomId: currentRoom,
        fileName: file.name,
        fileType: file.type,
        fileData: ev.target.result
      });
      appendFileUI('You', file.name, ev.target.result);
      showToast('File sent');
    };
    reader.readAsDataURL(file);
  });

  socket.on('file_receive', (data) => {
    showToast(`New file from ${data.sender}`);
    appendFileUI(data.sender, data.fileName, data.fileData);
  });

  function appendFileUI(sender, name, dataUrl) {
    const div = document.createElement('div');
    div.className = 'file-item';
    div.innerHTML = `
      <strong>${sender}:</strong> ${name}<br>
      <a href="${dataUrl}" download="${name}"><i class="fas fa-download"></i> Download</a>
    `;
    fileList.appendChild(div);
  }

});
