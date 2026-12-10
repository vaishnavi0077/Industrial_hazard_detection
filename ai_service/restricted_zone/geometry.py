import math
from numbers import Real
from typing import List, Optional, Sequence, Tuple

from shapely.geometry import Polygon


Point2D = Tuple[int, int]


def validate_polygon_points(
    points: Sequence[Sequence[Real]],
    frame_width: Optional[int] = None,
    frame_height: Optional[int] = None,
) -> List[Point2D]:
    if isinstance(points, (str, bytes)) or not isinstance(points, Sequence):
        raise ValueError("Polygon points must be a sequence of coordinate pairs")
    if len(points) < 3:
        raise ValueError("A restricted-zone polygon needs at least three vertices")

    validated_points = []
    for index, point in enumerate(points):
        if (
            isinstance(point, (str, bytes))
            or not isinstance(point, Sequence)
            or len(point) != 2
        ):
            raise ValueError(f"Polygon point {index + 1} must contain x and y coordinates")

        coordinates = []
        for coordinate in point:
            if isinstance(coordinate, bool) or not isinstance(coordinate, Real):
                raise ValueError(
                    f"Polygon point {index + 1} coordinates must be numbers"
                )
            if not math.isfinite(float(coordinate)):
                raise ValueError(
                    f"Polygon point {index + 1} coordinates must be finite"
                )
            coordinates.append(int(round(coordinate)))

        x, y = coordinates
        if frame_width is not None and not 0 <= x < frame_width:
            raise ValueError(f"Polygon point {index + 1} is outside the frame width")
        if frame_height is not None and not 0 <= y < frame_height:
            raise ValueError(f"Polygon point {index + 1} is outside the frame height")
        validated_points.append((x, y))

    polygon = Polygon(validated_points)
    if polygon.is_empty or polygon.area == 0 or not polygon.is_valid:
        raise ValueError(
            "Polygon points must form a valid, non-self-intersecting area"
        )

    return validated_points
