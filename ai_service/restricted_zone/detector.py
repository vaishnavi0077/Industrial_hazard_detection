from pathlib import Path
import math
from numbers import Real
from typing import List, Optional, Tuple

import cv2
import numpy as np
from shapely.geometry import Point, Polygon
from ultralytics import YOLO

from .geometry import Point2D, validate_polygon_points


PersonDetection = Tuple[int, int, int, int, float, bool]


def validate_video_path(input_path: Path) -> Path:
    input_path = Path(input_path).expanduser().resolve()
    if not input_path.exists():
        raise FileNotFoundError(f"Input video does not exist: {input_path}")
    if not input_path.is_file():
        raise ValueError(f"Input video path is not a file: {input_path}")
    return input_path


def validate_model_path(model_path: Path) -> Path:
    model_path = Path(model_path).expanduser().resolve()
    if not model_path.is_file():
        raise FileNotFoundError(
            f"YOLO model file was not found: {model_path}. "
            "Provide the path to yolov8n.pt with --model; no substitute model is used."
        )
    return model_path


def prepare_output_path(output_path: Path, input_path: Path) -> Path:
    output_path = Path(output_path).expanduser().resolve()
    if output_path.exists() and output_path.is_dir():
        raise ValueError(f"Output path points to a directory: {output_path}")
    if output_path == input_path:
        raise ValueError("Output video path must be different from the input video")
    if output_path.suffix.lower() != ".mp4":
        raise ValueError("Output video must use the .mp4 extension")

    try:
        output_path.parent.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise ValueError(
            f"Could not create output directory: {output_path.parent}"
        ) from error
    return output_path


def load_model(model_path: Path) -> YOLO:
    try:
        return YOLO(str(model_path))
    except Exception as error:
        raise RuntimeError(f"Could not load YOLO model from {model_path}: {error}") from error


def detect_people(
    frame: np.ndarray,
    model: YOLO,
    zone: Polygon,
    confidence_threshold: float,
) -> List[PersonDetection]:
    results = model.predict(
        source=frame,
        classes=[0],
        conf=confidence_threshold,
        imgsz=640,
        verbose=False,
    )
    boxes = results[0].boxes if results else None
    detections: List[PersonDetection] = []

    if boxes is not None:
        for box in boxes:
            confidence = float(box.conf[0])
            x1, y1, x2, y2 = (int(value) for value in box.xyxy[0].tolist())
            feet_x = (x1 + x2) // 2
            feet_y = y2
            is_restricted = zone.contains(Point(feet_x, feet_y))
            detections.append((x1, y1, x2, y2, confidence, is_restricted))

    return detections


def draw_person_detections(
    frame: np.ndarray,
    detections: List[PersonDetection],
) -> Tuple[int, int]:
    restricted_people = 0
    for x1, y1, x2, y2, confidence, is_restricted in detections:
        if is_restricted:
            restricted_people += 1
            color = (0, 0, 255)
            label = f"Restricted person: {confidence:.2f}"
        else:
            color = (0, 255, 0)
            label = f"Person: {confidence:.2f}"

        feet_x = (x1 + x2) // 2
        feet_y = y2
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        cv2.putText(
            frame,
            label,
            (x1, max(y1 - 10, 20)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            color,
            2,
        )
        cv2.circle(frame, (feet_x, feet_y), 6, color, -1)

    return len(detections), restricted_people


def process_video(
    input_path: Path,
    output_path: Path,
    model_path: Path,
    polygon_points: List[Point2D],
    confidence_threshold: float = 0.5,
    detection_interval: int = 3,
) -> int:
    input_path = validate_video_path(input_path)
    output_path = prepare_output_path(output_path, input_path)
    model_path = validate_model_path(model_path)

    if (
        isinstance(confidence_threshold, bool)
        or not isinstance(confidence_threshold, Real)
        or not math.isfinite(float(confidence_threshold))
        or not 0 <= confidence_threshold <= 1
    ):
        raise ValueError("Confidence threshold must be between 0 and 1")
    if (
        isinstance(detection_interval, bool)
        or not isinstance(detection_interval, int)
        or detection_interval < 1
    ):
        raise ValueError("Detection interval must be a positive integer")

    capture: Optional[cv2.VideoCapture] = None
    writer: Optional[cv2.VideoWriter] = None
    total_restricted_detections = 0

    try:
        capture = cv2.VideoCapture(str(input_path))
        if not capture.isOpened():
            raise ValueError(f"OpenCV could not open the input video: {input_path}")

        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        fps = float(capture.get(cv2.CAP_PROP_FPS))
        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        if width <= 0 or height <= 0:
            raise ValueError("Input video reports invalid frame dimensions")
        if not np.isfinite(fps) or fps <= 0:
            raise ValueError("Input video reports an invalid frame rate")

        validated_points = validate_polygon_points(
            polygon_points,
            frame_width=width,
            frame_height=height,
        )
        zone = Polygon(validated_points)
        model = load_model(model_path)

        writer = cv2.VideoWriter(
            str(output_path),
            cv2.VideoWriter_fourcc(*"mp4v"),
            fps,
            (width, height),
        )
        if not writer.isOpened():
            raise ValueError(
                f"OpenCV could not create the output video: {output_path}. "
                "Check the output directory and MP4 codec support."
            )

        frame_number = 0
        print(f"Processing video: {input_path}")
        print(f"Output video: {output_path}")
        print(
            f"Settings: confidence={confidence_threshold:.2f}, "
            f"detection interval={detection_interval} frame(s)"
        )

        while True:
            success, frame = capture.read()
            if not success:
                break

            frame_number += 1
            cv2.polylines(
                frame,
                [np.asarray(validated_points, dtype=np.int32)],
                True,
                (0, 0, 255),
                2,
            )
            label_x, label_y = validated_points[0]
            cv2.putText(
                frame,
                "Restricted Area",
                (label_x, max(label_y - 10, 20)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 0, 255),
                2,
            )

            if (frame_number - 1) % detection_interval == 0:
                detections = detect_people(
                    frame,
                    model,
                    zone,
                    confidence_threshold,
                )
                detected_people, restricted_people = draw_person_detections(
                    frame,
                    detections,
                )
                total_restricted_detections += restricted_people

                if restricted_people:
                    cv2.putText(
                        frame,
                        "RESTRICTED-ZONE ENTRY DETECTED",
                        (max(width // 10, 10), 50),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        1.0,
                        (0, 0, 255),
                        3,
                    )
                    confidence = next(
                        detection[4]
                        for detection in detections
                        if detection[5]
                    )
                    print(
                        f"\nFrame {frame_number}: restricted-zone person "
                        f"detected (confidence {confidence:.2f})"
                    )

                print(
                    f"\rFrame {frame_number}/{frame_count or '?'}: "
                    f"{detected_people} person(s), "
                    f"{restricted_people} in restricted zone",
                    end="",
                    flush=True,
                )

            writer.write(frame)

        print()
        if frame_number == 0:
            raise ValueError("The input video contains no readable frames")

        print(
            f"Processing complete: {frame_number} frame(s), "
            f"{total_restricted_detections} restricted-zone detection(s)."
        )
        print(f"Processed video saved to: {output_path}")
        return total_restricted_detections
    finally:
        if capture is not None:
            capture.release()
        if writer is not None:
            writer.release()
        cv2.destroyAllWindows()
