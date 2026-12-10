const { Server } = require("socket.io");

function initializeIncidentSocket(server) {
  const allowedOrigin = process.env.FRONTEND_URL || "http://localhost:5173";
  return new Server(server, {
    cors: {
      origin: allowedOrigin,
      methods: ["GET", "POST"],
    },
  });
}

function broadcastNewIncident(io, incident) {
  io.emit("incident:new", incident);
}

module.exports = {
  broadcastNewIncident,
  initializeIncidentSocket,
};