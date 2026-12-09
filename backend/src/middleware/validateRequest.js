function validateCameraInput(req, res, next) {
  const { camera_code, camera_name, location, status } = req.body;

  if (typeof camera_code !== "string" || !camera_code.trim()) {
    return res.status(400).json({
      success: false,
      message: "camera_code is required",
    });
  }

  if (typeof camera_name !== "string" || !camera_name.trim()) {
    return res.status(400).json({
      success: false,
      message: "camera_name is required",
    });
  }

  if (location !== undefined && typeof location !== "string") {
    return res.status(400).json({
      success: false,
      message: "location must be a string",
    });
  }

  const allowedStatuses = ["ACTIVE", "INACTIVE", "MAINTENANCE"];
  if (status !== undefined && !allowedStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "status must be ACTIVE, INACTIVE or MAINTENANCE",
    });
  }

  req.body.camera_code = camera_code.trim().toUpperCase();
  req.body.camera_name = camera_name.trim();
  req.body.location =
    typeof location === "string" && location.trim() ? location.trim() : null;

  next();
}

module.exports = {
  validateCameraInput,
};