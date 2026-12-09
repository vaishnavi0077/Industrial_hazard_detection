const express = require("express");
const { testDatabaseConnection } = require("../config/database");

const router = express.Router();

router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    status: "UP",
    timestamp: new Date().toISOString(),
  });
});

router.get("/db", async (req, res, next) => {
  try {
    await testDatabaseConnection();

    res.status(200).json({
      success: true,
      status: "UP",
      database: "workplace_safety_db",
    });
  } catch (error) {
    error.statusCode = 503;
    error.message = "Database connection unavailable";
    next(error);
  }
});

module.exports = router;