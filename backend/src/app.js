require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("node:path");

const healthRoutes = require("./routes/health.routes");
const cameraRoutes = require("./routes/camera.routes");
const incidentRoutes = require("./routes/incident.routes");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
  }),
);

app.use(express.json({ limit: "8mb" }));

app.use(
  "/uploads/incident_snapshots",
  express.static(path.resolve(__dirname, "../uploads/incident_snapshots"), {
    dotfiles: "deny",
    index: false,
  }),
);

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Industrial Hazard Detection API",
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/cameras", cameraRoutes);
app.use("/api/incidents", incidentRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

app.use(errorHandler);

module.exports = app;