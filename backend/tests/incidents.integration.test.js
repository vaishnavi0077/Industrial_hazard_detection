const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { test } = require("node:test");

const app = require("../src/app");
const { pool } = require("../src/config/database");
const { removeIncidentSnapshot } = require("../src/services/snapshot.storage");

test("incident API stores one snapshot, broadcasts once, and serves dashboard data", async (t) => {
  const previousApiKey = process.env.AI_SERVICE_API_KEY;
  const eventId = randomUUID();
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const snapshotBase64 = image.toString("base64");
  const broadcasts = [];
  let incident = null;

  process.env.AI_SERVICE_API_KEY = "test-service-key";
  app.set("io", {
    emit(eventName, payload) {
      broadcasts.push({ eventName, payload });
    },
  });

  const originalExecute = pool.execute;
  const originalQuery = pool.query;
  const originalGetConnection = pool.getConnection;

  pool.execute = async (sql) => {
    if (sql.includes("WHERE i.event_id = ?")) {
      return [incident ? [incident] : []];
    }
    if (sql.includes("ORDER BY i.detected_at")) {
      return [incident ? [incident] : []];
    }
    throw new Error("Unexpected pool.execute query in test");
  };
  pool.query = async (sql) => {
    if (sql.includes("COUNT(*) AS total_violations")) {
      return [
        [
          {
            total_violations: 1,
            total_violating_persons: 1,
            active_violations: 1,
          },
        ],
      ];
    }
    if (sql.includes("GROUP BY it.id")) {
      return [
        [
          {
            violation_type: "RESTRICTED_ZONE_ENTRY",
            violation_name: "Restricted-zone Entry",
            violation_count: 1,
            person_count: 1,
          },
        ],
      ];
    }
    throw new Error("Unexpected pool.query query in test");
  };
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      if (sql.includes("WHERE i.event_id = ?")) {
        return [incident ? [incident] : []];
      }
      if (sql.includes("FROM cameras")) {
        return [[{ id: 12 }]];
      }
      if (sql.includes("FROM incident_types")) {
        return [[{ id: 4, name: "Restricted-zone Entry" }]];
      }
      if (sql.includes("INSERT INTO incidents")) {
        incident = {
          id: 25,
          event_id: params[0],
          camera_id: params[1],
          camera_code: "CAM-001",
          camera_name: "Assembly Line Webcam",
          location: "Assembly line",
          violation_type: "RESTRICTED_ZONE_ENTRY",
          violation_name: "Restricted-zone Entry",
          severity: "HIGH",
          confidence: params[3],
          person_count: params[4],
          description: params[5],
          snapshot_url: params[6],
          detection_metadata: JSON.parse(params[7]),
          detected_at: params[8],
          status: "OPEN",
        };
        return [{ affectedRows: 1 }];
      }
      throw new Error("Unexpected connection.execute query in test");
    },
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    pool.execute = originalExecute;
    pool.query = originalQuery;
    pool.getConnection = originalGetConnection;
    if (previousApiKey === undefined) {
      delete process.env.AI_SERVICE_API_KEY;
    } else {
      process.env.AI_SERVICE_API_KEY = previousApiKey;
    }
    app.set("io", undefined);
    await removeIncidentSnapshot(eventId);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const payload = {
    event_id: eventId,
    camera_code: "CAM-001",
    violation_type: "RESTRICTED_ZONE_ENTRY",
    confidence: 0.91,
    person_count: 1,
    detected_at: "2026-12-10T09:00:00.000Z",
    detection_metadata: { frame_width: 640, frame_height: 480 },
    snapshot_base64: snapshotBase64,
  };

  const unauthorized = await fetch(`${baseUrl}/api/incidents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(unauthorized.status, 401);

  const createdResponse = await fetch(`${baseUrl}/api/incidents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "test-service-key",
    },
    body: JSON.stringify(payload),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.equal(created.created, true);
  assert.equal(created.data.camera_name, "Assembly Line Webcam");
  assert.equal(broadcasts.length, 1);
  assert.equal(broadcasts[0].eventName, "incident:new");

  const imageResponse = await fetch(
    `${baseUrl}${created.data.snapshot_url}`,
  );
  assert.equal(imageResponse.status, 200);
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), image);

  const duplicateResponse = await fetch(`${baseUrl}/api/incidents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "test-service-key",
    },
    body: JSON.stringify(payload),
  });
  assert.equal(duplicateResponse.status, 200);
  assert.equal((await duplicateResponse.json()).created, false);
  assert.equal(broadcasts.length, 1);

  const summaryResponse = await fetch(`${baseUrl}/api/incidents/summary`);
  const summary = await summaryResponse.json();
  assert.equal(summary.data.total_violations, 1);
  assert.equal(summary.data.total_violating_persons, 1);
  assert.equal(
    summary.data.categories[0].violation_type,
    "RESTRICTED_ZONE_ENTRY",
  );

  const historyResponse = await fetch(`${baseUrl}/api/incidents?limit=5`);
  const history = await historyResponse.json();
  assert.equal(history.data.length, 1);
  assert.equal(history.data[0].snapshot_url, created.data.snapshot_url);
});
