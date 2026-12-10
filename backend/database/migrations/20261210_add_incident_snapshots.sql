USE workplace_safety_db;

ALTER TABLE incidents
  ADD COLUMN person_count SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER confidence,
  ADD COLUMN snapshot_url VARCHAR(512) NULL AFTER description;

INSERT INTO incident_types (code, name, description, is_active)
VALUES (
  'RESTRICTED_ZONE_ENTRY',
  'Restricted-zone Entry',
  'A person entered a configured restricted zone.',
  TRUE
)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  is_active = VALUES(is_active);
