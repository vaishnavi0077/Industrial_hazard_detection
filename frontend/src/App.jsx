import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || window.location.origin;
const HISTORY_LIMIT = 50;

function incidentImageUrl(snapshotUrl) {
  if (!snapshotUrl) return null;
  return /^https?:\/\//i.test(snapshotUrl)
    ? snapshotUrl
    : `${API_BASE_URL}${snapshotUrl}`;
}

function mergeIncidents(current, incoming) {
  const uniqueIncidents = new Map();
  [...incoming, ...current].forEach((incident) => {
    if (incident?.event_id && !uniqueIncidents.has(incident.event_id)) {
      uniqueIncidents.set(incident.event_id, incident);
    }
  });
  return [...uniqueIncidents.values()]
    .sort(
      (left, right) =>
        new Date(right.detected_at).getTime() -
        new Date(left.detected_at).getTime(),
    )
    .slice(0, HISTORY_LIMIT);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function getJson(path) {
  const response = await fetch(`${API_BASE_URL}${path}`);
  const body = await response.json();
  if (!response.ok || !body.success) {
    throw new Error(body.message || "The dashboard API request failed");
  }
  return body.data;
}

function App() {
  const [summary, setSummary] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundError, setSoundError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [alert, setAlert] = useState(null);

  const seenEventIds = useRef(new Set());
  const soundEnabledRef = useRef(false);
  const audioContextRef = useRef(null);
  const oscillatorsRef = useRef([]);
  const alertTimeoutRef = useRef(null);

  const stopBuzzer = useCallback(() => {
    if (alertTimeoutRef.current) {
      window.clearTimeout(alertTimeoutRef.current);
      alertTimeoutRef.current = null;
    }
    oscillatorsRef.current.forEach((oscillator) => {
      try {
        oscillator.stop();
      } catch {
        // Oscillators that have already stopped need no further action.
      }
    });
    oscillatorsRef.current = [];
  }, []);

  const playBuzzer = useCallback(() => {
    const audioContext = audioContextRef.current;
    if (!soundEnabledRef.current || !audioContext) return;

    stopBuzzer();
    audioContext.resume().catch(() => {
      setSoundError("Browser audio is unavailable. Re-enable sound to retry.");
    });

    const startAt = audioContext.currentTime + 0.03;
    const tones = [880, 660, 880, 660, 880];
    tones.forEach((frequency, index) => {
      const start = startAt + index * 0.32;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.24, start + 0.02);
      gain.gain.setValueAtTime(0.24, start + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.27);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.28);
      oscillatorsRef.current.push(oscillator);
    });

    alertTimeoutRef.current = window.setTimeout(() => {
      oscillatorsRef.current = [];
      alertTimeoutRef.current = null;
    }, 1900);
  }, [stopBuzzer]);

  const refreshSummary = useCallback(async () => {
    const nextSummary = await getJson("/api/incidents/summary");
    setSummary(nextSummary);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getJson("/api/incidents/summary"),
      getJson(`/api/incidents?limit=${HISTORY_LIMIT}`),
      getJson("/api/cameras"),
    ])
      .then(([nextSummary, history, cameraResponse]) => {
        if (!active) return;
        const cameraList = Array.isArray(cameraResponse)
          ? cameraResponse
          : cameraResponse.data || [];
        history.forEach((incident) => {
          if (incident.event_id) seenEventIds.current.add(incident.event_id);
        });
        setSummary(nextSummary);
        setIncidents((current) => mergeIncidents(current, history));
        setCameras(cameraList);
        setError("");
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const socket = io(SOCKET_URL);
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("incident:new", (incident) => {
      if (!incident?.event_id || seenEventIds.current.has(incident.event_id)) {
        return;
      }
      seenEventIds.current.add(incident.event_id);
      setIncidents((current) =>
        [incident, ...current]
          .filter(
            (item, index, list) =>
              list.findIndex((candidate) => candidate.event_id === item.event_id) ===
              index,
          )
          .slice(0, HISTORY_LIMIT),
      );
      setAlert(incident);
      if (soundEnabledRef.current) playBuzzer();
      refreshSummary().catch((requestError) => setError(requestError.message));
    });

    return () => {
      active = false;
      socket.disconnect();
      stopBuzzer();
    };
  }, [playBuzzer, refreshSummary, stopBuzzer]);

  const enableSound = async () => {
    const AudioContextConstructor =
      window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      setSoundError("This browser does not support Web Audio alerts.");
      return;
    }

    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextConstructor();
      }
      await audioContextRef.current.resume();
      soundEnabledRef.current = true;
      setSoundEnabled(true);
      setSoundError("");
    } catch {
      setSoundError("Could not enable browser audio. Try again.");
    }
  };

  const muteSound = () => {
    soundEnabledRef.current = false;
    setSoundEnabled(false);
    stopBuzzer();
  };

  const acknowledgeAlert = () => {
    stopBuzzer();
    setAlert(null);
  };

  const categoryRows = summary?.categories || [];
  const maximumCategoryCount = Math.max(
    1,
    ...categoryRows.map((category) => category.violation_count),
  );
  const activeCameras = cameras.filter((camera) => camera.status === "ACTIVE").length;

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">IH</div>
          <div>
            <strong>INDUSTRIAL</strong>
            <span>HAZARD DETECTION</span>
          </div>
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Dashboard navigation">
          <a className="nav-item active" href="#overview"><span>▦</span> Overview</a>
          <a className="nav-item" href="#incidents"><span>⚠</span> Violations</a>
          <a className="nav-item" href="#categories"><span>▥</span> Categories</a>
        </nav>
        <div className="sidebar-footer">
          <div className="connection-indicator">
            <span className={connected ? "status-dot online" : "status-dot"} />
            <span>{connected ? "Live connection" : "Connecting..."}</span>
          </div>
          <div className="camera-count">
            <span>Active cameras</span>
            <strong>{loading || !summary ? "—" : activeCameras}</strong>
          </div>
          <small>Industrial safety monitoring</small>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div>
            <div className="eyebrow">SUPERVISOR CONSOLE</div>
            <h1>Safety overview</h1>
          </div>
          <div className="topbar-actions">
            <div className={`live-status ${connected ? "connected" : ""}`}>
              <span className="status-dot" />
              {connected ? "LIVE" : "OFFLINE"}
            </div>
            {!soundEnabled ? (
              <button className="sound-button" onClick={enableSound}>
                <span aria-hidden="true">◖</span> Enable Sound Alerts
              </button>
            ) : (
              <button className="sound-button enabled" onClick={muteSound}>
                <span aria-hidden="true">♫</span> Mute Sound
              </button>
            )}
          </div>
        </header>

        {soundError && <p className="inline-error" role="alert">{soundError}</p>}
        {error && (
          <div className="error-banner" role="alert">
            <strong>Dashboard data unavailable</strong>
            <span>{error}</span>
          </div>
        )}
        {alert && (
          <section className="alert-banner" role="alert">
            <div className="alert-symbol">!</div>
            <div className="alert-copy">
              <strong>Restricted-zone entry detected</strong>
              <span>
                {alert.camera_name || alert.camera_code} · {formatDate(alert.detected_at)}
              </span>
            </div>
            {soundEnabled ? (
              <button className="acknowledge-button" onClick={acknowledgeAlert}>
                Acknowledge / Stop buzzer
              </button>
            ) : (
              <button
                className="dismiss-button"
                onClick={() => setAlert(null)}
                aria-label="Dismiss alert"
              >
                ×
              </button>
            )}
          </section>
        )}

        <section className="summary-grid" aria-label="Violation summary">
          <SummaryCard
            title="Total violations"
            value={summary?.total_violations}
            note="Recorded incidents"
            icon="!"
            tone="amber"
            loading={loading || !summary}
          />
          <SummaryCard
            title="Persons detected"
            value={summary?.total_violating_persons}
            note="People involved in violations"
            icon="P"
            tone="blue"
            loading={loading || !summary}
          />
          <SummaryCard
            title="Active violations"
            value={summary?.active_violations}
            note="Open incidents"
            icon="↗"
            tone="red"
            loading={loading || !summary}
          />
        </section>

        <section className="content-grid">
          <section className="panel category-panel" id="categories">
            <div className="panel-heading">
              <div>
                <h2>Violation categories</h2>
                <p>Counts from recorded incident data</p>
              </div>
              <span className="panel-tag">BY TYPE</span>
            </div>
            {loading ? (
              <div className="empty-state">Loading categories…</div>
            ) : !summary ? (
              <div className="empty-state">Category data unavailable.</div>
            ) : categoryRows.length === 0 ? (
              <div className="empty-state">No violations recorded yet.</div>
            ) : (
              <div className="category-list">
                {categoryRows.map((category) => (
                  <div className="category-row" key={category.violation_type}>
                    <div className="category-label">
                      <span>{category.violation_name}</span>
                      <strong>{category.violation_count}</strong>
                    </div>
                    <div
                      className="category-track"
                      role="img"
                      aria-label={`${category.violation_name}: ${category.violation_count}`}
                    >
                      <span
                        style={{
                          width: `${(category.violation_count / maximumCategoryCount) * 100}%`,
                        }}
                      />
                    </div>
                    <small>{category.person_count} person(s)</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel camera-panel">
            <div className="panel-heading">
              <div>
                <h2>Camera sources</h2>
                <p>Registered monitoring locations</p>
              </div>
              <span className="panel-tag">
                {loading || !summary ? "—" : activeCameras} ACTIVE
              </span>
            </div>
            {loading ? (
              <div className="empty-state">Loading cameras…</div>
            ) : !summary ? (
              <div className="empty-state">Camera data unavailable.</div>
            ) : cameras.length === 0 ? (
              <div className="empty-state">No cameras registered.</div>
            ) : (
              <ul className="camera-list">
                {cameras.map((camera) => (
                  <li key={camera.id}>
                    <span className={`camera-state ${camera.status.toLowerCase()}`} />
                    <div>
                      <strong>{camera.camera_name}</strong>
                      <small>{camera.location || camera.camera_code}</small>
                    </div>
                    <span className="camera-status">{camera.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </section>

        <section className="panel incidents-panel" id="incidents">
          <div className="panel-heading incidents-heading">
            <div>
              <h2>Recent violations</h2>
              <p>Latest incidents from the detection service</p>
            </div>
            <span className="panel-tag">{incidents.length} SHOWN</span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Violation type</th>
                  <th>Camera / location</th>
                  <th>Detected</th>
                  <th>Confidence</th>
                  <th>Status</th>
                  <th>Snapshot</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((incident) => {
                  const imageUrl = incidentImageUrl(incident.snapshot_url);
                  return (
                    <tr key={incident.event_id}>
                      <td>
                        <strong className="incident-id">
                          #{String(incident.id || incident.event_id).slice(-8)}
                        </strong>
                        <small>{incident.person_count} person(s)</small>
                      </td>
                      <td>
                        <span className="violation-pill">
                          {incident.violation_name || incident.violation_type}
                        </span>
                      </td>
                      <td>
                        <strong>{incident.camera_name || incident.camera_code}</strong>
                        <small>{incident.location || "Location not set"}</small>
                      </td>
                      <td>{formatDate(incident.detected_at)}</td>
                      <td>{(Number(incident.confidence) * 100).toFixed(1)}%</td>
                      <td>
                        <span className={`incident-status ${String(incident.status).toLowerCase()}`}>
                          {incident.status}
                        </span>
                      </td>
                      <td>
                        {imageUrl ? (
                          <a
                            className="snapshot-link"
                            href={imageUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <img src={imageUrl} alt="Violation snapshot" loading="lazy" />
                            View
                          </a>
                        ) : (
                          <span className="no-snapshot">Not available</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!loading && incidents.length === 0 && (
                  <tr>
                    <td colSpan="7" className="empty-table">
                      {error
                        ? "Incident history unavailable."
                        : "No violations have been recorded."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            Showing up to {HISTORY_LIMIT} newest incidents
          </div>
        </section>
        <footer className="page-footer">
          Industrial Hazard Detection <span>·</span> Supervisor monitoring
        </footer>
      </main>
    </div>
  );
}

function SummaryCard({ title, value, note, icon, tone, loading }) {
  return (
    <article className="summary-card">
      <div className={`summary-icon ${tone}`} aria-hidden="true">{icon}</div>
      <div className="summary-copy">
        <span>{title}</span>
        <strong>{loading ? "—" : Number(value ?? 0).toLocaleString()}</strong>
        <small>{note}</small>
      </div>
    </article>
  );
}

export default App;
