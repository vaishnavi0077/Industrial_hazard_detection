const express = require("express");

const {
  getIncidents,
  getSummary,
  postIncident,
} = require("../controllers/incident.controller");
const { requireServiceAuth } = require("../middleware/serviceAuth");
const { validateIncidentInput } = require("../middleware/validateIncident");

const router = express.Router();

router.get("/summary", getSummary);
router.get("/", getIncidents);
router.post("/", requireServiceAuth, validateIncidentInput, postIncident);

module.exports = router;