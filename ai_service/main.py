import argparse
from pathlib import Path
from typing import Optional, Sequence

import cv2

if __package__:
    from .restricted_zone.backend_client import BackendIncidentReporter
    from .restricted_zone.detector import (
        process_video,
        validate_model_path,
        validate_video_path,
    )
    from .restricted_zone.polygon_selector import (
        select_polygon,
        show_polygon_preview,
    )
    from .restricted_zone.live_monitor import monitor_camera
else:
    from restricted_zone.backend_client import BackendIncidentReporter
    from restricted_zone.detector import (
        process_video,
        validate_model_path,
        validate_video_path,
    )
    from restricted_zone.polygon_selector import (
        select_polygon,
        show_polygon_preview,
    )
    from restricted_zone.live_monitor import monitor_camera


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Detect people whose feet are inside a selected restricted zone "
            "in a video or live camera feed."
        )
    )
    parser.add_argument(
        "--input",
        type=Path,
        help="Path to the input video",
    )
    parser.add_argument(
        "--source",
        choices=("webcam", "ip"),
        help="Live camera source type (webcam or IP camera)",
    )
    parser.add_argument(
        "--camera-index",
        type=int,
        default=0,
        help="Webcam index (default: 0)",
    )
    parser.add_argument(
        "--camera-url",
        help="RTSP or HTTP URL for an IP camera stream",
    )
    parser.add_argument(
        "--backend-url",
        help="Node.js API base URL (default: AI_BACKEND_URL or localhost:5000)",
    )
    parser.add_argument(
        "--camera-code",
        help="Database camera code (default: AI_CAMERA_CODE or CAM-001)",
    )
    parser.add_argument(
        "--record",
        action="store_true",
        help="Save the processed live camera feed to ai_service/output/",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("ai_service/output/restricted_zone_processed.mp4"),
        help="Processed MP4 output path",
    )
    parser.add_argument(
        "--model",
        type=Path,
        default=Path("yolov8n.pt"),
        help="Path to the YOLOv8 Nano model weights (default: ./yolov8n.pt)",
    )
    parser.add_argument(
        "--confidence",
        type=float,
        default=0.5,
        help="Person detection confidence threshold from 0 to 1 (default: 0.5)",
    )
    parser.add_argument(
        "--detection-interval",
        type=int,
        default=3,
        help="Run detection once every N frames (default: 3)",
    )
    parser.add_argument(
        "--show-preview",
        action="store_true",
        help="Show a one-frame preview of the selected polygon before processing",
    )
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)

    try:
        if args.input is not None and args.source is not None:
            raise ValueError("Use either --input for video or --source for live camera")
        if args.input is None and args.source is None:
            raise ValueError("Provide --input for video or --source for live camera")
        if args.source is None and (args.camera_url is not None or args.record):
            raise ValueError("--camera-url and --record require a live --source")
        if args.source == "webcam" and args.camera_url is not None:
            raise ValueError("--camera-url can only be used with --source ip")
        if args.source == "ip" and not args.camera_url:
            raise ValueError("--camera-url is required with --source ip")
        if args.source == "webcam" and args.camera_index < 0:
            raise ValueError("--camera-index must be a non-negative integer")

        validate_model_path(args.model)
        if not 0 <= args.confidence <= 1:
            raise ValueError("--confidence must be between 0 and 1")
        if args.detection_interval < 1:
            raise ValueError("--detection-interval must be a positive integer")

        if args.source is not None:
            camera_source = (
                args.camera_index
                if args.source == "webcam"
                else args.camera_url
            )
            reporter = BackendIncidentReporter.from_environment(
                backend_url=args.backend_url,
                camera_code=args.camera_code,
            )
            if reporter is None:
                print(
                    "Backend incident reporting is disabled; set "
                    "AI_SERVICE_API_KEY to enable it."
                )
            try:
                monitor_camera(
                    source=camera_source,
                    model_path=args.model,
                    confidence_threshold=args.confidence,
                    detection_interval=args.detection_interval,
                    record=args.record,
                    on_violation=reporter.submit if reporter else None,
                )
            finally:
                if reporter is not None:
                    reporter.close()
            return 0

        input_path = validate_video_path(args.input)
        print(f"Selecting restricted-zone polygon from: {input_path}")
        polygon_points = select_polygon(input_path)
        if polygon_points is None:
            print("Processing cancelled; no output video was generated.")
            return 0
        print(f"Selected polygon vertices: {polygon_points}")

        if args.show_preview:
            show_polygon_preview(input_path, polygon_points)

        process_video(
            input_path=input_path,
            output_path=args.output,
            model_path=args.model,
            polygon_points=polygon_points,
            confidence_threshold=args.confidence,
            detection_interval=args.detection_interval,
        )
        return 0
    except (OSError, ValueError, RuntimeError, cv2.error) as error:
        print(f"Error: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
