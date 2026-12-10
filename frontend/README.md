# Supervisor dashboard

Install dependencies and run the React/Vite dashboard:

```powershell
npm install
npm run dev
```

By default, Vite proxies `/api`, `/uploads`, and Socket.IO to
`http://127.0.0.1:5000`. For a different backend, set `VITE_API_URL` and
`VITE_SOCKET_URL` in a local `.env` file and configure the backend's
`FRONTEND_URL` to the dashboard origin.

The page fetches the database summary, camera list, and recent incident history
on load. New `incident:new` messages update the summary/history without a
refresh. Browser audio starts only after clicking **Enable Sound Alerts**;
use **Acknowledge / Stop buzzer** to stop an alert that is currently sounding.

The teammate's reference screenshot was not present in the workspace or chat
attachments when this dashboard was created, so the current layout is a
functional provisional design rather than a screenshot-matched recreation.
