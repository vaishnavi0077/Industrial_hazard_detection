# Restricted-zone detection

Install the existing Python dependencies from the repository root:

```powershell
python -m pip install -r ai_service/requirements.txt
```

Use the existing video-file workflow:

```powershell
python ai_service/main.py --input "path/to/video.mp4" --model "yolov8n.pt"
```

Start monitoring the default webcam (use another non-negative index if needed):

```powershell
python ai_service/main.py --source webcam --camera-index 0 --model "yolov8n.pt"
```

Start an IP camera stream by supplying its actual RTSP or HTTP URL:

```powershell
python ai_service/main.py --source ip --camera-url "YOUR_RTSP_OR_HTTP_STREAM_URL" --model "yolov8n.pt"
```

Add `--record` to save the processed live feed to a timestamped MP4 under
`ai_service/output/`. The selected model must be a local weights file; the
service does not download replacement weights.

To report new restricted-zone entries to the Node.js backend, set the same
`AI_SERVICE_API_KEY` value used by `backend/.env` in the Python process. The
optional `AI_BACKEND_URL` defaults to `http://127.0.0.1:5000`, and
`AI_CAMERA_CODE` defaults to the seeded `CAM-001` camera:

```powershell
$env:AI_SERVICE_API_KEY = "<same key configured in backend/.env>"
$env:AI_BACKEND_URL = "http://127.0.0.1:5000"
$env:AI_CAMERA_CODE = "CAM-001"
python ai_service/main.py --source webcam --camera-index 0 --model "yolov8n.pt"
```

The service sends one event when the restricted-zone person count changes
from zero to non-zero. A new event is generated after the zone clears and a
person enters again. If the API key is unset, camera detection continues but
backend incident reporting is explicitly disabled.

When the polygon window appears, click to add vertices, press **Enter** to
finish, **D** to remove the last vertex, **C** to clear, or **Esc** to cancel.
The selection window may resize the feed; points are mapped back to the
original camera-frame dimensions used by detection. During monitoring, press
**P** to pause/resume, **R** to redraw the zone, or **Q**/**Esc** to stop.
