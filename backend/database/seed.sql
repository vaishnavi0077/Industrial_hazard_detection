USE workplace_safety_db;

INSERT INTO cameras (camera_code, camera_name, location, status)
VALUES
  ('CAM-001', 'Assembly Line Webcam', 'Assembly line - test location', 'ACTIVE'),
  ('CAM-002', 'Loading Bay Camera', 'Loading bay - test location', 'ACTIVE')
ON DUPLICATE KEY UPDATE
  camera_name = VALUES(camera_name),
  location = VALUES(location),
  status = VALUES(status);

INSERT INTO incident_types (code, name, description, is_active)
VALUES
  ('PPE_VIOLATION', 'PPE Violation', 'Required personal protective equipment is missing.', TRUE),
  ('UNSAFE_POSTURE', 'Unsafe Posture', 'A potentially unsafe worker posture was detected.', TRUE),
  ('FALL_DETECTED', 'Fall Detected', 'A potential fall incident was detected.', TRUE),
  ('RESTRICTED_ZONE_ENTRY', 'Restricted-zone Entry', 'A person entered a configured restricted zone.', TRUE)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  is_active = VALUES(is_active);