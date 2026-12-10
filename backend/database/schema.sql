CREATE DATABASE IF NOT EXISTS workplace_safety_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE workplace_safety_db;

CREATE TABLE IF NOT EXISTS cameras (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  camera_code VARCHAR(50) NOT NULL,
  camera_name VARCHAR(100) NOT NULL,
  location VARCHAR(255) NULL,
  status ENUM('ACTIVE', 'INACTIVE', 'MAINTENANCE') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_cameras_camera_code (camera_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS incident_types (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_incident_types_code (code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS incidents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id CHAR(36) NOT NULL,
  camera_id BIGINT UNSIGNED NOT NULL,
  incident_type_id BIGINT UNSIGNED NOT NULL,
  tracking_id INTEGER UNSIGNED NULL,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  confidence DECIMAL(5,4) NOT NULL,
  person_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  description VARCHAR(1000) NOT NULL,
  snapshot_url VARCHAR(512) NULL,
  detection_metadata JSON NULL,
  detected_at TIMESTAMP(3) NOT NULL,
  status ENUM('OPEN', 'ACKNOWLEDGED', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_incidents_event_id (event_id),
  CONSTRAINT chk_incidents_confidence
    CHECK (confidence >= 0 AND confidence <= 1),
  CONSTRAINT fk_incidents_camera
    FOREIGN KEY (camera_id) REFERENCES cameras(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_incident_type
    FOREIGN KEY (incident_type_id) REFERENCES incident_types(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_incidents_camera_id (camera_id),
  INDEX idx_incidents_incident_type_id (incident_type_id),
  INDEX idx_incidents_status (status),
  INDEX idx_incidents_detected_at (detected_at),
  INDEX idx_incidents_created_at (created_at)
) ENGINE=InnoDB;