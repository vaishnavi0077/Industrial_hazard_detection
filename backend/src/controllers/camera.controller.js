const { pool } = require("../config/database");

async function getAllCameras(req, res, next) {
  try {
    const [cameras] = await pool.query(
      `SELECT id, camera_code, camera_name, location, status, created_at, updated_at
       FROM cameras
       ORDER BY id ASC`,
    );

    res.status(200).json({
      success: true,
      data: cameras,
    });
  } catch (error) {
    next(error);
  }
}

async function getCameraById(req, res, next) {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Camera id must be a positive integer",
      });
    }

    const [rows] = await pool.execute(
      `SELECT id, camera_code, camera_name, location, status, created_at, updated_at
       FROM cameras
       WHERE id = ?`,
      [id],
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Camera not found",
      });
    }

    res.status(200).json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    next(error);
  }
}

async function createCamera(req, res, next) {
  try {
    const {
      camera_code,
      camera_name,
      location,
      status = "ACTIVE",
    } = req.body;

    const [result] = await pool.execute(
      `INSERT INTO cameras (camera_code, camera_name, location, status)
       VALUES (?, ?, ?, ?)`,
      [camera_code, camera_name, location, status],
    );

    const [rows] = await pool.execute(
      `SELECT id, camera_code, camera_name, location, status, created_at, updated_at
       FROM cameras
       WHERE id = ?`,
      [result.insertId],
    );

    res.status(201).json({
      success: true,
      message: "Camera created successfully",
      data: rows[0],
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      error.statusCode = 409;
      error.message = "A camera with this camera_code already exists";
    }
    next(error);
  }
}

module.exports = {
  getAllCameras,
  getCameraById,
  createCamera,
};