require("dotenv").config();

const http = require("node:http");
const app = require("./src/app");
const { initializeIncidentSocket } = require("./src/sockets/incident.socket");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT) || 5000;
const server = http.createServer(app);
const io = initializeIncidentSocket(server);

app.set("io", io);

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});