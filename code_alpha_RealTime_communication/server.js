const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const { sequelize, User } = require('./database');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { 
  cors: { origin: '*' },
  maxHttpBufferSize: 1e8 // Increase buffer for file sharing (100MB)
});

const PORT = process.env.PORT || 3003; // Port 3003
const SECRET_KEY = 'super_secret_rtc_key';

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- AUTH MIDDLEWARE & ROUTES ---
app.post('/api/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    await User.create({ username, password: hashedPassword });
    res.status(201).json({ message: 'User registered' });
  } catch (error) {
    res.status(400).json({ error: 'Username taken' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ where: { username } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    
    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) return res.status(401).json({ error: 'Invalid password' });
    
    const token = jwt.sign({ id: user.id, username: user.username }, SECRET_KEY);
    res.json({ token, username: user.username });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// --- SOCKET.IO WEBRTC SIGNALING & APP LOGIC ---
const users = {}; // Map socket.id to username

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join_room', ({ roomId, username }) => {
    socket.join(roomId);
    users[socket.id] = username;
    // Notify others in the room
    socket.to(roomId).emit('user_joined', { id: socket.id, username });
    
    // Send existing users in room to the new user
    const clients = io.sockets.adapter.rooms.get(roomId);
    if (clients) {
      const usersInRoom = Array.from(clients).filter(id => id !== socket.id).map(id => ({ id, username: users[id] }));
      socket.emit('all_users', usersInRoom);
    }
  });

  // WebRTC Signaling
  socket.on('offer', (data) => {
    io.to(data.target).emit('offer', {
      caller: socket.id,
      sdp: data.sdp,
      username: users[socket.id]
    });
  });

  socket.on('answer', (data) => {
    io.to(data.target).emit('answer', {
      caller: socket.id,
      sdp: data.sdp
    });
  });

  socket.on('ice_candidate', (data) => {
    io.to(data.target).emit('ice_candidate', {
      caller: socket.id,
      candidate: data.candidate
    });
  });

  // Whiteboard sync
  socket.on('draw', (data) => {
    socket.to(data.roomId).emit('draw', data);
  });
  
  socket.on('clear_board', (roomId) => {
    socket.to(roomId).emit('clear_board');
  });

  // File Sharing (Forwarding chunks)
  socket.on('file_share', (data) => {
    socket.to(data.roomId).emit('file_receive', {
      sender: users[socket.id],
      fileName: data.fileName,
      fileData: data.fileData,
      fileType: data.fileType
    });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    const username = users[socket.id];
    delete users[socket.id];
    // Broadcast disconnect to all rooms this user was in
    socket.broadcast.emit('user_left', { id: socket.id, username });
  });
});

// --- INIT & RUN ---
sequelize.sync().then(() => {
  console.log('Database synced');
  server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Unable to sync database:', err);
});
