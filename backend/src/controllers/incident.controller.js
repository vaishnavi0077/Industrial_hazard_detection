const {
  createIncident,
  getDashboardSummary,
  getIncidentHistory,
} = require("../services/incident.service");
const { broadcastNewIncident } = require("../sockets/incident.socket");

async function postIncident(req, res, next) {
  try {
    const result = await createIncident(req.incidentInput);
    if (result.created) {
      const io = req.app.get("io");
      if (io) {
        broadcastNewIncident(io, result.incident);
      }
    }

    return res.status(result.created ? 201 : 200).json({
      success: true,
      created: result.created,
      data: result.incident,
    });
  } catch (error) {
    return next(error);
  }
}

async function getIncidents(req, res, next) {
  try {
    const requestedLimit = Number(req.query.limit || 50);
    if (
      !Number.isInteger(requestedLimit) ||
      requestedLimit < 1 ||
      requestedLimit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "limit must be an integer between 1 and 100",
      });
    }

    const incidents = await getIncidentHistory(requestedLimit);
    return res.status(200).json({
      success: true,
      data: incidents,
    });
  } catch (error) {
    return next(error);
  }
}

async function getSummary(req, res, next) {
  try {
    const summary = await getDashboardSummary();
    return res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getIncidents,
  getSummary,
  postIncident,
};
