// Randomeetbd backend — Node.js + Express + Socket.IO
// Messages, reports, and block pairs are kept in memory only.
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
const partners = new Map();
const lastMessageAt = new Map();
const lastReportAt = new Map();
const blockedPairs = new Set();
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, service: "Randomeetbd" }));
function pairKey(a, b) { return [a, b].sort().join(":"); }
function isBlocked(a, b) { return !!a && !!b && blockedPairs.has(pairKey(a, b)); }
function getOnlineCount() {
  // Count unique browser visitors, not duplicate Socket.IO connections/tabs.
  const visitors = new Set();
  for (const socket of io.sockets.sockets.values()) {
    visitors.add(socket.data.clientKey || socket.id);
  }
  return visitors.size;
}
function emitOnlineCount() {
  io.emit("online_count", getOnlineCount());
}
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
    const candidateSocket = io.sockets.sockets.get(candidate);
    if (!candidateSocket || candidate === socket.id || partners.has(candidate)) continue;
    if (isBlocked(socket.data.clientKey, candidateSocket.data.clientKey)) {
      socket.emit("match_skipped");
      candidateSocket.emit("match_skipped");
      continue;
    }
    otherId = candidate;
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
  const rawKey = socket.handshake.auth && socket.handshake.auth.clientKey;
  socket.data.clientKey = typeof rawKey === "string" && /^[a-zA-Z0-9_-]{12,80}$/.test(rawKey) ? rawKey : socket.id;
  emitOnlineCount();
  socket.on("find", () => findPartner(socket));
  socket.on("next", () => { endPair(socket.id, true); findPartner(socket); });
  socket.on("end", () => { endPair(socket.id, true); socket.emit("chat_ended"); });
  socket.on("message", payload => {
    const partnerId = partners.get(socket.id);
    const text = payload && typeof payload.text === "string" ? payload.text.trim() : "";
    if (!partnerId || !text) return;
    if (text.length > 1000) {
      socket.emit("error_message", { message: "Message is too long (max 1000 characters)." });
      return;
    }
    const now = Date.now();
    if (now - (lastMessageAt.get(socket.id) || 0) < 450) {
      socket.emit("error_message", { message: "Please slow down." });
      return;
    }
    lastMessageAt.set(socket.id, now);
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit("message", { text });
  });
  socket.on("typing", value => {
    const partnerId = partners.get(socket.id);
    const partnerSocket = partnerId && io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit("partner_typing", { typing: value === true });
  });
  socket.on("block_stranger", () => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) {
      socket.emit("block_result", { ok: false, message: "You are not connected to a stranger." });
      return;
    }
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      blockedPairs.add(pairKey(socket.data.clientKey, partnerSocket.data.clientKey));
      partnerSocket.emit("stranger_left");
    }
    endPair(socket.id, false);
    socket.emit("block_result", { ok: true, message: "Stranger blocked for this server session." });
  });
  socket.on("report_stranger", payload => {
    const partnerId = partners.get(socket.id);
    const partnerSocket = partnerId && io.sockets.sockets.get(partnerId);
    if (!partnerSocket) {
      socket.emit("report_result", { ok: false, message: "No active stranger to report." });
      return;
    }
    const now = Date.now();
    if (now - (lastReportAt.get(socket.id) || 0) < 60000) {
      socket.emit("report_result", { ok: false, message: "Please wait before sending another report." });
      return;
    }
    const allowed = ["Harassment or abuse", "Spam or advertising", "Inappropriate content", "Threats or safety concern", "Other"];
    const reason = payload && allowed.includes(payload.reason) ? payload.reason : "Other";
    lastReportAt.set(socket.id, now);
    console.warn("[Randomeetbd report]", JSON.stringify({
      at: new Date().toISOString(), reason,
      reporter: socket.data.clientKey, reported: partnerSocket.data.clientKey
    }));
    socket.emit("report_result", { ok: true, message: "Report submitted. Thank you for helping keep the community safer." });
  });
  socket.on("disconnect", () => {
    endPair(socket.id, true);
    lastMessageAt.delete(socket.id);
    lastReportAt.delete(socket.id);
    emitOnlineCount();
  });
});
server.listen(PORT, "0.0.0.0", () => console.log(`Randomeetbd server running on port ${PORT}`));
