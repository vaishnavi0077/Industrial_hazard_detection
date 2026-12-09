const express = require("express");

const {
  getAllCameras,
  getCameraById,
  createCamera,
} = require("../controllers/camera.controller");
const { validateCameraInput } = require("../middleware/validateRequest");

const router = express.Router();

router.get("/", getAllCameras);
router.get("/:id", getCameraById);
router.post("/", validateCameraInput, createCamera);

module.exports = router;