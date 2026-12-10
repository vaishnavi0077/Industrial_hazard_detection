const { timingSafeEqual } = require("node:crypto");

function requireServiceAuth(req, res, next) {
  const expectedKey = process.env.AI_SERVICE_API_KEY;
  const providedKey = req.get("x-api-key");

  if (!expectedKey) {
    return res.status(503).json({
      success: false,
      message: "AI service authentication is not configured",
    });
  }

  if (typeof providedKey !== "string") {
    return res.status(401).json({
      success: false,
      message: "Invalid service credentials",
    });
  }

  const expected = Buffer.from(expectedKey);
  const provided = Buffer.from(providedKey);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid service credentials",
    });
  }

  return next();
}

module.exports = { requireServiceAuth };