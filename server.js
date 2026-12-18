// Randomeetbd backend — Node.js + Express + Socket.IO
// Install: npm install
// Run: npm start
// This server keeps messages in memory only; it does not save chat history.

const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.ALLOWED_ORIGIN || "*" },
  pingInterval: 25000,
  pingTimeout: 20000
});

const PORT = process.env.PORT || 3000;
const waiting = [];
const partners = new Map(); // socketId -> partnerSocketId
const lastMessageAt = new Map();

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, service: "Randomeetbd" }));

function removeFromQueue(id) {
  const index = waiting.indexOf(id);
  if (index !== -1) waiting.splice(index, 1);
}
function endPair(id, notifyPartner = true) {
  removeFromQueue(id);
  const partnerId = partners.get(id);
  partners.delete(id);
  if (partnerId) {
    partners.delete(partnerId);
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket && notifyPartner) partnerSocket.emit("stranger_left");
  }
}
function findPartner(socket) {
  removeFromQueue(socket.id);
  endPair(socket.id, true);

  let otherId = null;
  while (waiting.length && !otherId) {
    const candidate = waiting.shift();
    if (candidate !== socket.id && io.sockets.sockets.has(candidate) && !partners.has(candidate)) {
      otherId = candidate;
    }
  }

  if (!otherId) {
    waiting.push(socket.id);
    socket.emit("waiting");
    return;
  }

  partners.set(socket.id, otherId);
  partners.set(otherId, socket.id);
  const otherSocket = io.sockets.sockets.get(otherId);
  socket.emit("matched");
  if (otherSocket) otherSocket.emit("matched");
}

io.on("connection", socket => {
  socket.on("find", () => findPartner(socket));

  socket.on("next", () => {
    endPair(socket.id, true);
    findPartner(socket);
  });

  socket.on("end", () => {
    endPair(socket.id, true);
    socket.emit("chat_ended");
  });

  socket.on("message", payload => {
    const partnerId = partners.get(socket.id);
    const text = payload && typeof payload.text === "string" ? payload.text.trim() : "";
    if (!partnerId || !text) return;
    if (text.length > 1000) {
      socket.emit("error_message", { message: "Message is too long (max 1000 characters)." });
      return;
    }
    const now = Date.now();
    const last = lastMessageAt.get(socket.id) || 0;
    if (now - last < 450) {
      socket.emit("error_message", { message: "Please slow down." });
      return;
    }
    lastMessageAt.set(socket.id, now);
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit("message", { text });
  });

  socket.on("typing", value => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit("partner_typing", { typing: value === true });
  });

  socket.on("disconnect", () => {
    endPair(socket.id, true);
    lastMessageAt.delete(socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Randomeetbd server running on port ${PORT}`);
});
