const { pool } = require("../config/database");
const {
  removeIncidentSnapshot,
  saveIncidentSnapshot,
} = require("./snapshot.storage");

function createServiceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function findIncidentByEventId(database, eventId) {
  const [rows] = await database.execute(
    `SELECT i.id, i.event_id, i.camera_id, c.camera_code, c.camera_name,
            c.location, it.code AS violation_type, it.name AS violation_name,
            i.severity, i.confidence, i.person_count, i.description,
            i.snapshot_url, i.detection_metadata, i.detected_at, i.status,
            i.created_at
     FROM incidents i
     INNER JOIN cameras c ON c.id = i.camera_id
     INNER JOIN incident_types it ON it.id = i.incident_type_id
     WHERE i.event_id = ?`,
    [eventId],
  );
  return rows[0] || null;
}

async function createIncident(input) {
  const existing = await findIncidentByEventId(pool, input.eventId);
  if (existing) {
    return { incident: existing, created: false };
  }

  const connection = await pool.getConnection();
  let savedSnapshot = false;
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [cameraRows] = await connection.execute(
      `SELECT id
       FROM cameras
       WHERE camera_code = ? AND status = 'ACTIVE'`,
      [input.cameraCode],
    );
    if (cameraRows.length === 0) {
      throw createServiceError("Active camera was not found", 404);
    }

    const [typeRows] = await connection.execute(
      `SELECT id, name
       FROM incident_types
       WHERE code = ? AND is_active = TRUE`,
      [input.violationType],
    );
    if (typeRows.length === 0) {
      throw createServiceError("Active incident type was not found", 422);
    }

    const snapshot = await saveIncidentSnapshot(
      input.eventId,
      input.snapshotBase64,
    );
    savedSnapshot = true;

    const description =
      input.personCount === 1
        ? "Person entered the restricted zone"
        : `${input.personCount} persons entered the restricted zone`;
    const metadata = JSON.stringify(input.detectionMetadata);

    await connection.execute(
      `INSERT INTO incidents
         (event_id, camera_id, incident_type_id, severity, confidence,
          person_count, description, snapshot_url, detection_metadata,
          detected_at)
       VALUES (?, ?, ?, 'HIGH', ?, ?, ?, ?, ?, ?)`,
      [
        input.eventId,
        cameraRows[0].id,
        typeRows[0].id,
        input.confidence,
        input.personCount,
        description,
        snapshot.snapshotUrl,
        metadata,
        input.detectedAt,
      ],
    );

    const incident = await findIncidentByEventId(connection, input.eventId);
    if (!incident) {
      throw new Error("Inserted incident could not be retrieved");
    }
    await connection.commit();
    transactionStarted = false;
    return { incident, created: true };
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch {
        console.error("Could not roll back an incident database transaction");
      }
    }
    if (savedSnapshot) {
      try {
        await removeIncidentSnapshot(input.eventId);
      } catch {
        console.error("Could not remove an unassociated incident snapshot");
      }
    }

    if (error.code === "ER_DUP_ENTRY") {
      const duplicate = await findIncidentByEventId(pool, input.eventId);
      if (duplicate) {
        return { incident: duplicate, created: false };
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function getIncidentHistory(limit) {
  const [rows] = await pool.execute(
    `SELECT i.id, i.event_id, i.camera_id, c.camera_code, c.camera_name,
            c.location, it.code AS violation_type, it.name AS violation_name,
            i.severity, i.confidence, i.person_count, i.description,
            i.snapshot_url, i.detection_metadata, i.detected_at, i.status,
            i.created_at
     FROM incidents i
     INNER JOIN cameras c ON c.id = i.camera_id
     INNER JOIN incident_types it ON it.id = i.incident_type_id
     ORDER BY i.detected_at DESC, i.id DESC
     LIMIT ?`,
    [limit],
  );
  return rows;
}

async function getDashboardSummary() {
  const [summaryRows] = await pool.query(
    `SELECT COUNT(*) AS total_violations,
            COALESCE(SUM(person_count), 0) AS total_violating_persons,
            SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) AS active_violations
     FROM incidents`,
  );
  const [categoryRows] = await pool.query(
    `SELECT it.code AS violation_type, it.name AS violation_name,
            COUNT(*) AS violation_count,
            COALESCE(SUM(i.person_count), 0) AS person_count
     FROM incidents i
     INNER JOIN incident_types it ON it.id = i.incident_type_id
     GROUP BY it.id, it.code, it.name
     ORDER BY violation_count DESC, it.name ASC`,
  );
  const summary = summaryRows[0];

  return {
    total_violations: Number(summary.total_violations),
    total_violating_persons: Number(summary.total_violating_persons),
    active_violations: Number(summary.active_violations || 0),
    categories: categoryRows.map((category) => ({
      violation_type: category.violation_type,
      violation_name: category.violation_name,
      violation_count: Number(category.violation_count),
      person_count: Number(category.person_count),
    })),
  };
}

module.exports = {
  createIncident,
  getDashboardSummary,
  getIncidentHistory,
};