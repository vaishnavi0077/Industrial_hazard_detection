import base64
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
import json
import logging
import os
import time
from typing import List, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import uuid

import cv2
import numpy as np

from .detector import PersonDetection


LOGGER = logging.getLogger(__name__)
DEFAULT_BACKEND_URL = "http://127.0.0.1:5000"
DEFAULT_CAMERA_CODE = "CAM-001"


class BackendIncidentReporter:
    def __init__(self, backend_url: str, api_key: str, camera_code: str) -> None:
        try:
            parsed_url = urlsplit(backend_url)
            hostname = parsed_url.hostname
        except ValueError as error:
            raise ValueError("AI_BACKEND_URL is invalid") from error

        if (
            parsed_url.scheme.lower() not in {"http", "https"}
            or not hostname
            or parsed_url.username is not None
            or parsed_url.password is not None
        ):
            raise ValueError(
                "AI_BACKEND_URL must be an HTTP(S) URL without embedded credentials"
            )
        if not api_key.strip():
            raise ValueError("AI_SERVICE_API_KEY must not be empty")
        if not camera_code.strip():
            raise ValueError("AI_CAMERA_CODE must not be empty")

        self._endpoint = f"{backend_url.rstrip('/')}/api/incidents"
        self._api_key = api_key
        self._camera_code = camera_code.strip().upper()
        self._executor = ThreadPoolExecutor(
            max_workers=1,
            thread_name_prefix="incident-reporter",
        )

    @classmethod
    def from_environment(
        cls,
        backend_url: Optional[str] = None,
        camera_code: Optional[str] = None,
    ) -> Optional["BackendIncidentReporter"]:
        api_key = os.environ.get("AI_SERVICE_API_KEY")
        if not api_key:
            return None
        return cls(
            backend_url or os.environ.get("AI_BACKEND_URL", DEFAULT_BACKEND_URL),
            api_key,
            camera_code or os.environ.get("AI_CAMERA_CODE", DEFAULT_CAMERA_CODE),
        )

    def submit(
        self,
        frame: np.ndarray,
        restricted_detections: List[PersonDetection],
    ) -> None:
        if not restricted_detections:
            return

        try:
            success, encoded_frame = cv2.imencode(
                ".jpg",
                frame,
                [cv2.IMWRITE_JPEG_QUALITY, 85],
            )
            if not success:
                raise RuntimeError("OpenCV could not encode the incident image")
        except (cv2.error, RuntimeError) as error:
            LOGGER.error("Could not prepare an incident image (%s)", type(error).__name__)
            return

        payload = {
            "event_id": str(uuid.uuid4()),
            "camera_code": self._camera_code,
            "violation_type": "RESTRICTED_ZONE_ENTRY",
            "confidence": max(detection[4] for detection in restricted_detections),
            "person_count": len(restricted_detections),
            "detected_at": datetime.now(timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "detection_metadata": {
                "frame_width": int(frame.shape[1]),
                "frame_height": int(frame.shape[0]),
                "restricted_people": [
                    {
                        "bounding_box": list(detection[:4]),
                        "confidence": detection[4],
                    }
                    for detection in restricted_detections
                ],
            },
            "snapshot_base64": base64.b64encode(
                encoded_frame.tobytes()
            ).decode("ascii"),
        }
        future = self._executor.submit(self._send, payload)
        future.add_done_callback(self._report_failure)

    def close(self) -> None:
        self._executor.shutdown(wait=True)

    def _send(self, payload: dict) -> None:
        request = Request(
            self._endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-API-Key": self._api_key,
            },
            method="POST",
        )
        for attempt in range(3):
            try:
                with urlopen(request, timeout=5) as response:
                    if response.status < 200 or response.status >= 300:
                        raise RuntimeError("Backend rejected the incident")
                return
            except HTTPError as error:
                if error.code < 500 or attempt == 2:
                    raise
            except (URLError, TimeoutError, OSError):
                if attempt == 2:
                    raise
            time.sleep(0.5 * (2**attempt))

    @staticmethod
    def _report_failure(future: Future) -> None:
        try:
            future.result()
        except HTTPError as error:
            LOGGER.error(
                "Backend incident reporting failed with HTTP status %s",
                error.code,
            )
        except (URLError, TimeoutError, RuntimeError, OSError) as error:
            LOGGER.error(
                "Backend incident reporting failed (%s)",
                type(error).__name__,
            )

