"""Restricted-zone person detection."""

from .detector import process_video
from .geometry import validate_polygon_points
from .live_monitor import monitor_camera, open_camera
from .polygon_selector import select_polygon, select_polygon_from_frame

__all__ = [
    "monitor_camera",
    "open_camera",
    "process_video",
    "select_polygon",
    "select_polygon_from_frame",
    "validate_polygon_points",
]
