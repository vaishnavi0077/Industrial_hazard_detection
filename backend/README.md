# Node.js incident API

The existing MySQL camera and incident tables are retained. Apply the additive
migration once to an existing database before starting incident ingestion:

```powershell
Get-Content -Raw .\database\migrations\20261210_add_incident_snapshots.sql | mysql -h localhost -P 3306 -u root -p
```

The migration adds a person count and snapshot URL to `incidents` and seeds the
`RESTRICTED_ZONE_ENTRY` incident type. For a new database, use `database/schema.sql`
and then `database/seed.sql`.

Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`AI_SERVICE_API_KEY`, and `FRONTEND_URL` in `.env`. Never put the service key
in the frontend. The Python process must separately receive the same API key
in its environment.

Start the backend from this directory:

```powershell
npm install
npm run dev
```

Incident endpoints:

- `GET /api/incidents/summary` — database-backed totals and observed categories.
- `GET /api/incidents?limit=50` — newest incident history, including camera and
  snapshot URL.
- `POST /api/incidents` — authenticated AI-service event ingestion.
- Socket.IO broadcasts newly committed incidents as `incident:new`.

JPEG snapshots are written under `uploads/incident_snapshots/` and served at
`/uploads/incident_snapshots/<event-id>.jpg`. Storage is encapsulated in
`src/services/snapshot.storage.js` so the backing store can later be replaced.