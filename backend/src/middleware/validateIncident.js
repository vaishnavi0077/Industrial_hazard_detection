const EVENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE_PATTERN = /^[A-Z0-9_-]{1,50}$/;
const MAX_SNAPSHOT_BASE64_LENGTH = 6 * 1024 * 1024;

function validateIncidentInput(req, res, next) {
  const {
    event_id: eventId,
    camera_code: cameraCode,
    violation_type: violationType,
    confidence,
    person_count: personCount,
    detected_at: detectedAt,
    detection_metadata: detectionMetadata,
    snapshot_base64: snapshotBase64,
  } = req.body || {};

  if (typeof eventId !== "string" || !EVENT_ID_PATTERN.test(eventId)) {
    return res.status(400).json({
      success: false,
      message: "event_id must be a UUID",
    });
  }
  if (typeof cameraCode !== "string" || !CODE_PATTERN.test(cameraCode)) {
    return res.status(400).json({
      success: false,
      message: "camera_code must be a valid camera code",
    });
  }
  if (
    typeof violationType !== "string" ||
    !CODE_PATTERN.test(violationType)
  ) {
    return res.status(400).json({
      success: false,
      message: "violation_type must be a valid incident type code",
    });
  }
  if (
    typeof confidence !== "number" ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return res.status(400).json({
      success: false,
      message: "confidence must be a number between 0 and 1",
    });
  }
  if (
    !Number.isInteger(personCount) ||
    personCount < 1 ||
    personCount > 100
  ) {
    return res.status(400).json({
      success: false,
      message: "person_count must be an integer between 1 and 100",
    });
  }
  if (
    typeof detectedAt !== "string" ||
    !Number.isFinite(Date.parse(detectedAt))
  ) {
    return res.status(400).json({
      success: false,
      message: "detected_at must be a valid date-time string",
    });
  }
  if (
    detectionMetadata === null ||
    typeof detectionMetadata !== "object" ||
    Array.isArray(detectionMetadata)
  ) {
    return res.status(400).json({
      success: false,
      message: "detection_metadata must be an object",
    });
  }
  if (
    typeof snapshotBase64 !== "string" ||
    snapshotBase64.length === 0 ||
    snapshotBase64.length > MAX_SNAPSHOT_BASE64_LENGTH
  ) {
    return res.status(400).json({
      success: false,
      message: "snapshot_base64 must contain a JPEG image smaller than 4.5 MB",
    });
  }

  req.incidentInput = {
    eventId: eventId.toLowerCase(),
    cameraCode: cameraCode.trim().toUpperCase(),
    violationType: violationType.trim().toUpperCase(),
    confidence,
    personCount,
    detectedAt: new Date(detectedAt),
    detectionMetadata,
    snapshotBase64,
  };
  return next();
}

module.exports = { validateIncidentInput };
