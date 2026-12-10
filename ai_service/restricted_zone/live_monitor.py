from datetime import datetime
from pathlib import Path
from typing import Callable, List, Optional, Union
from urllib.parse import urlsplit

import cv2
import numpy as np
from shapely.geometry import Polygon

from .detector import (
    PersonDetection,
    detect_people,
    draw_person_detections,
    load_model,
    validate_model_path,
)
from .geometry import validate_polygon_points
from .polygon_selector import select_polygon_from_frame


CameraSource = Union[int, str]


def _validate_camera_url(camera_url: str) -> str:
    if not isinstance(camera_url, str) or not camera_url.strip():
        raise ValueError("An RTSP or HTTP camera URL is required")
    try:
        parsed_url = urlsplit(camera_url.strip())
        hostname = parsed_url.hostname
    except ValueError as error:
        raise ValueError("The camera URL is invalid") from error

    if parsed_url.scheme.lower() not in {"rtsp", "rtsps", "http", "https"}:
        raise ValueError("Camera URL must use RTSP, RTSPS, HTTP, or HTTPS")
    if not hostname:
        raise ValueError("Camera URL must include a host")
    return camera_url.strip()


def open_camera(source: CameraSource) -> cv2.VideoCapture:
    if isinstance(source, bool):
        raise ValueError("Camera index must be a non-negative integer")
    if isinstance(source, int):
        if source < 0:
            raise ValueError("Camera index must be a non-negative integer")
        capture_source: Union[int, str] = source
        failure_message = (
            f"Could not open webcam at camera index {source}. "
            "Check that the camera is connected and the index is correct."
        )
    elif isinstance(source, str):
        capture_source = _validate_camera_url(source)
        failure_message = (
            "Could not connect to the IP camera stream. "
            "Check the camera URL, network access, and camera credentials."
        )
    else:
        raise ValueError("Camera source must be a webcam index or stream URL")

    capture = cv2.VideoCapture(capture_source)
    if not capture.isOpened():
        capture.release()
        raise ValueError(failure_message)
    return capture


def _recording_path() -> Path:
    output_dir = Path(__file__).resolve().parents[1] / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    output_path = output_dir / f"live_restricted_zone_{timestamp}.mp4"
    suffix = 1
    while output_path.exists():
        output_path = output_dir / f"live_restricted_zone_{timestamp}_{suffix}.mp4"
        suffix += 1
    return output_path


def _draw_live_status(
    frame: np.ndarray,
    restricted_people: int,
    paused: bool = False,
) -> None:
    height, width = frame.shape[:2]
    cv2.putText(
        frame,
        f"Restricted-zone persons: {restricted_people}",
        (10, max(height - 20, 25)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.7,
        (0, 0, 255) if restricted_people else (255, 255, 255),
        2,
    )
    if restricted_people:
        cv2.putText(
            frame,
            "WARNING: PERSON IN RESTRICTED ZONE",
            (max(width // 10, 10), 50),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (0, 0, 255),
            3,
        )
    if paused:
        cv2.putText(
            frame,
            "PAUSED - press P to resume",
            (10, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            (0, 255, 255),
            2,
        )


def monitor_camera(
    source: CameraSource,
    model_path: Path,
    confidence_threshold: float = 0.5,
    detection_interval: int = 3,
    record: bool = False,
    on_violation: Optional[
        Callable[[np.ndarray, List[PersonDetection]], None]
    ] = None,
) -> int:
    model_path = validate_model_path(model_path)
    if not 0 <= confidence_threshold <= 1:
        raise ValueError("Confidence threshold must be between 0 and 1")
    if detection_interval < 1:
        raise ValueError("Detection interval must be a positive integer")

    capture: Optional[cv2.VideoCapture] = None
    writer: Optional[cv2.VideoWriter] = None
    window_name = "Live Restricted Zone Monitoring"

    try:
        capture = open_camera(source)
        success, frame = capture.read()
        if not success or frame is None:
            raise ValueError(
                "Camera connected but did not provide an initial frame. "
                "Check the camera stream and try again."
            )

        height, width = frame.shape[:2]
        if width <= 0 or height <= 0:
            raise ValueError("Camera returned a frame with invalid dimensions")

        polygon_points = select_polygon_from_frame(frame)
        if polygon_points is None:
            print("Monitoring cancelled; no camera recording was started.")
            return 0
        validated_points = validate_polygon_points(
            polygon_points,
            frame_width=width,
            frame_height=height,
        )
        zone = Polygon(validated_points)
        model = load_model(model_path)

        if record:
            output_path = _recording_path()
            fps = float(capture.get(cv2.CAP_PROP_FPS))
            if not np.isfinite(fps) or fps <= 0:
                fps = 20.0
            writer = cv2.VideoWriter(
                str(output_path),
                cv2.VideoWriter_fourcc(*"mp4v"),
                fps,
                (width, height),
            )
            if not writer.isOpened():
                raise ValueError(
                    f"OpenCV could not create the live recording: {output_path}. "
                    "Check MP4 codec support and the output directory."
                )
            print(f"Live recording: {output_path}")

        cv2.namedWindow(window_name, cv2.WINDOW_NORMAL)
        cv2.resizeWindow(window_name, min(width, 1280), min(height, 720))
        print(
            "Live monitoring started. Press Q or Esc to stop, "
            "P to pause/resume, or R to redraw the restricted zone."
        )

        frame_number = 0
        restricted_people = 0
        paused = False
        running = True
        next_frame = frame
        current_frame = frame

        while running:
            if not paused:
                if next_frame is None:
                    success, next_frame = capture.read()
                    if not success or next_frame is None:
                        print(
                            "Camera disconnected or stopped providing frames. "
                            "Monitoring ended."
                        )
                        break
                    current_frame = next_frame

                current_height, current_width = next_frame.shape[:2]
                if (current_width, current_height) != (width, height):
                    print(
                        "Camera frame dimensions changed. Monitoring ended "
                        "to avoid applying the polygon at incorrect coordinates."
                    )
                    break

                frame_number += 1
                display_frame = next_frame.copy()
                entry_detections: List[PersonDetection] = []
                if (frame_number - 1) % detection_interval == 0:
                    was_restricted = restricted_people > 0
                    detections = detect_people(
                        next_frame,
                        model,
                        zone,
                        confidence_threshold,
                    )
                    _, restricted_people = draw_person_detections(
                        display_frame,
                        detections,
                    )
                    if restricted_people and not was_restricted:
                        entry_detections = [
                            detection for detection in detections if detection[5]
                        ]

                cv2.polylines(
                    display_frame,
                    [np.asarray(validated_points, dtype=np.int32)],
                    True,
                    (0, 0, 255),
                    2,
                )
                _draw_live_status(display_frame, restricted_people)
                if entry_detections and on_violation is not None:
                    on_violation(display_frame, entry_detections)
                cv2.imshow(window_name, display_frame)
                if writer is not None:
                    writer.write(display_frame)
                current_frame = next_frame
                next_frame = None
            else:
                paused_frame = current_frame.copy()
                cv2.polylines(
                    paused_frame,
                    [np.asarray(validated_points, dtype=np.int32)],
                    True,
                    (0, 0, 255),
                    2,
                )
                _draw_live_status(paused_frame, restricted_people, paused=True)
                cv2.imshow(window_name, paused_frame)

            key = cv2.waitKey(30 if paused else 1) & 0xFF
            if key in (ord("q"), ord("Q"), 27):
                running = False
            elif key in (ord("p"), ord("P")):
                paused = not paused
            elif key in (ord("r"), ord("R")):
                replacement_points = select_polygon_from_frame(current_frame)
                if replacement_points is not None:
                    validated_points = validate_polygon_points(
                        replacement_points,
                        frame_width=width,
                        frame_height=height,
                    )
                    zone = Polygon(validated_points)
                    restricted_people = 0

        print(f"Live monitoring stopped after {frame_number} frame(s).")
        return restricted_people
    finally:
        if capture is not None:
            capture.release()
        if writer is not None:
            writer.release()
        cv2.destroyAllWindows()
