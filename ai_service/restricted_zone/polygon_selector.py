from pathlib import Path
from typing import List, Optional, Tuple

import cv2
import numpy as np

from .geometry import Point2D, validate_polygon_points


def select_polygon(
    video_path: Path,
    frame_index: int = 30,
) -> Optional[List[Point2D]]:
    video_path = Path(video_path).expanduser().resolve()
    if not video_path.is_file():
        raise FileNotFoundError(f"Input video does not exist: {video_path}")

    capture = cv2.VideoCapture(str(video_path))
    window_name = "Select Restricted Zone"

    try:
        if not capture.isOpened():
            raise ValueError(f"OpenCV could not open the input video: {video_path}")

        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        selected_frame = min(max(frame_index, 0), max(frame_count - 1, 0))
        capture.set(cv2.CAP_PROP_POS_FRAMES, selected_frame)
        success, frame = capture.read()
        if not success or frame is None:
            raise ValueError("Could not read a frame for polygon selection")

        return select_polygon_from_frame(frame, window_name)
    finally:
        capture.release()
        cv2.destroyAllWindows()


def select_polygon_from_frame(
    frame: np.ndarray,
    window_name: str = "Select Restricted Zone",
) -> Optional[List[Point2D]]:
    if frame is None or not hasattr(frame, "shape") or len(frame.shape) < 2:
        raise ValueError("A valid camera frame is required for polygon selection")

    height, width = frame.shape[:2]
    if width <= 0 or height <= 0:
        raise ValueError("Camera frame has invalid dimensions")

    display_scale = min(1.0, 1280 / width, 720 / height)
    display_width = max(1, int(round(width * display_scale)))
    display_height = max(1, int(round(height * display_scale)))
    display_scale_x = display_width / width
    display_scale_y = display_height / height
    display_image = (
        frame.copy()
        if display_width == width and display_height == height
        else cv2.resize(frame, (display_width, display_height))
    )
    points: List[Tuple[int, int]] = []

    def to_display(point: Tuple[int, int]) -> Tuple[int, int]:
        return (
            int(round(point[0] * display_scale_x)),
            int(round(point[1] * display_scale_y)),
        )

    def redraw() -> None:
        rendered_frame = display_image.copy()
        instructions = [
            "Click to add polygon vertices",
            "D: delete last point | C: clear | ENTER: finish | ESC: cancel",
        ]
        for line_number, text in enumerate(instructions):
            cv2.putText(
                rendered_frame,
                text,
                (10, 30 + line_number * 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 0, 255),
                2,
            )

        for point_number, point in enumerate(points, start=1):
            display_point = to_display(point)
            cv2.circle(rendered_frame, display_point, 6, (0, 0, 255), -1)
            cv2.putText(
                rendered_frame,
                str(point_number),
                (display_point[0] + 10, display_point[1] - 10),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 255, 255),
                2,
            )
        if len(points) > 1:
            cv2.polylines(
                rendered_frame,
                [
                    np.asarray(
                        [to_display(point) for point in points],
                        dtype=np.int32,
                    )
                ],
                len(points) >= 3,
                (0, 255, 0),
                2,
            )
        cv2.imshow(window_name, rendered_frame)

    def on_mouse(
        event: int,
        x: int,
        y: int,
        _flags: int,
        _parameter: object,
    ) -> None:
        del _flags, _parameter
        if event == cv2.EVENT_LBUTTONDOWN:
            if 0 <= x < display_width and 0 <= y < display_height:
                source_x = min(int(x / display_scale_x), width - 1)
                source_y = min(int(y / display_scale_y), height - 1)
                points.append((source_x, source_y))
                redraw()
            else:
                print("Click was outside the video frame; point ignored.")

    cv2.namedWindow(window_name, cv2.WINDOW_AUTOSIZE)
    try:
        cv2.setMouseCallback(window_name, on_mouse)
        redraw()

        while True:
            key = cv2.waitKey(0) & 0xFF
            if key in (10, 13):
                try:
                    return validate_polygon_points(points, width, height)
                except ValueError as error:
                    print(f"Cannot finish polygon: {error}")
            elif key in (ord("d"), ord("D")):
                if points:
                    points.pop()
                redraw()
            elif key in (ord("c"), ord("C")):
                points.clear()
                redraw()
            elif key == 27:
                print("Polygon selection cancelled.")
                return None
    finally:
        cv2.destroyWindow(window_name)


def show_polygon_preview(video_path: Path, points: List[Point2D]) -> None:
    capture = cv2.VideoCapture(str(video_path))
    window_name = "Restricted Zone Preview - press any key to continue"

    try:
        if not capture.isOpened():
            raise ValueError(f"OpenCV could not open the input video: {video_path}")

        success, frame = capture.read()
        if not success or frame is None:
            raise ValueError("Could not read a frame for polygon preview")

        cv2.polylines(
            frame,
            [np.asarray(points, dtype=np.int32)],
            True,
            (0, 0, 255),
            2,
        )
        cv2.imshow(window_name, frame)
        cv2.waitKey(0)
    finally:
        capture.release()
        cv2.destroyAllWindows()
