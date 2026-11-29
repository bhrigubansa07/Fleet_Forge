import math
from typing import Any, Dict, List, Optional, Tuple
from app.modules.fleet_impact.schemas import KinematicProgress


EARTH_RADIUS_METERS = 6371000.0


def haversine_distance(
    lon1: float, lat1: float, lon2: float, lat2: float
) -> float:
    """Computes great-circle distance between two GPS coordinates in meters."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_METERS * c


def point_to_segment_distance(
    px: float, py: float, ax: float, ay: float, bx: float, by: float
) -> Tuple[float, Tuple[float, float], float]:
    """
    Computes minimum Euclidean/geodesic distance from point P to line segment AB.
    Returns (distance_meters, (closest_lon, closest_lat), projection_ratio_t).
    """
    # Approximate locally via flat projection for small distances
    # Scale x (lon) by cos(mean_lat)
    mean_lat_rad = math.radians((ay + by) / 2.0)
    cos_lat = math.cos(mean_lat_rad)

    dx = (bx - ax) * cos_lat
    dy = by - ay
    seg_len_sq = dx * dx + dy * dy

    if seg_len_sq < 1e-12:
        dist = haversine_distance(px, py, ax, ay)
        return dist, (ax, ay), 0.0

    dpx = (px - ax) * cos_lat
    dpy = py - ay
    t = max(0.0, min(1.0, (dpx * dx + dpy * dy) / seg_len_sq))

    closest_lon = ax + t * (bx - ax)
    closest_lat = ay + t * (by - ay)
    dist = haversine_distance(px, py, closest_lon, closest_lat)
    return dist, (closest_lon, closest_lat), t


def project_point_onto_polyline(
    point: Tuple[float, float], polyline: List[List[float]]
) -> Tuple[float, int, float, Tuple[float, float]]:
    """
    Finds the projection of a point [lon, lat] onto a polyline sequence of [lon, lat].
    Returns:
    - min_distance_m: distance to closest point on polyline
    - closest_segment_index: index i of the segment [i, i+1]
    - distance_along_polyline_m: cumulative distance along route to closest point
    - closest_point: (lon, lat) of the projection
    """
    px, py = point[0], point[1]
    min_dist = float("inf")
    closest_seg_idx = 0
    closest_point = (polyline[0][0], polyline[0][1])
    closest_t = 0.0

    # Cumulative segment lengths
    cumulative_lengths = [0.0]
    total_dist = 0.0
    for i in range(len(polyline) - 1):
        seg_dist = haversine_distance(
            polyline[i][0], polyline[i][1], polyline[i + 1][0], polyline[i + 1][1]
        )
        total_dist += seg_dist
        cumulative_lengths.append(total_dist)

    for i in range(len(polyline) - 1):
        ax, ay = polyline[i][0], polyline[i][1]
        bx, by = polyline[i + 1][0], polyline[i + 1][1]
        dist, proj, t = point_to_segment_distance(px, py, ax, ay, bx, by)
        if dist < min_dist:
            min_dist = dist
            closest_seg_idx = i
            closest_point = proj
            closest_t = t

    seg_len = (
        cumulative_lengths[closest_seg_idx + 1] - cumulative_lengths[closest_seg_idx]
    )
    dist_along = cumulative_lengths[closest_seg_idx] + (closest_t * seg_len)
    return min_dist, closest_seg_idx, dist_along, closest_point


class ImpactThresholds:
    """
    Configurable physical thresholds for route impact evaluation.

    Rationale:
    - direct_obstruction_buffer_m (default 150m): Represents standard highway rights-of-way,
      interchange slip-roads, and GPS inaccuracy margin where a disruption physically blocks traversal.
    - spillover_buffer_m (default 800m): Urban grid / corridor radius where arterial diversion and
      backlog queuing impact secondary access roads without directly cutting the polyline.
    - approaching_distance_m (default 1000m): Distance threshold where emergency safety reaction or
      last-safe-exit hold procedures take precedence over strategic re-routing.
    - approaching_time_seconds (default 60s): Reaction horizon at commercial speeds (~60 km/h) to
      execute deceleration and avoid entering the blockage.
    - downstream_clearance_tolerance_m (default 25m): Numerical hysteresis allowing vehicles on the
      fringe of the hazard point to avoid jitter between ahead and behind states.
    """

    def __init__(
        self,
        direct_obstruction_buffer_m: float = 150.0,
        spillover_buffer_m: float = 800.0,
        approaching_distance_m: float = 1000.0,
        approaching_time_seconds: float = 60.0,
        downstream_clearance_tolerance_m: float = 25.0,
    ):
        self.direct_obstruction_buffer_m = direct_obstruction_buffer_m
        self.spillover_buffer_m = spillover_buffer_m
        self.approaching_distance_m = approaching_distance_m
        self.approaching_time_seconds = approaching_time_seconds
        self.downstream_clearance_tolerance_m = downstream_clearance_tolerance_m


def evaluate_incident_on_route(
    vehicle_lon: float,
    vehicle_lat: float,
    vehicle_speed_kmh: float,
    vehicle_heading: float,
    incident_geometry: Dict[str, Any],
    route_polyline: List[List[float]],
    buffer_meters: Optional[float] = None,
    thresholds: Optional[ImpactThresholds] = None,
) -> KinematicProgress:
    """
    Evaluates whether an incident lies ahead on a vehicle's planned route,
    accounting for travel direction, cumulative route distance, and lateral proximity.
    """
    cfg = thresholds or ImpactThresholds()
    effective_buffer = buffer_meters if buffer_meters is not None else cfg.direct_obstruction_buffer_m

    if not route_polyline or len(route_polyline) < 2:
        # Invalid route polyline
        return KinematicProgress(
            is_ahead=False,
            distance_along_route_m=0.0,
            estimated_time_to_impact_s=None,
            route_intersection_point=None,
            closest_point_on_route=(vehicle_lon, vehicle_lat),
            distance_off_route_m=float("inf"),
        )

    # 1. Project vehicle onto route polyline
    _, _, veh_dist_along, _ = project_point_onto_polyline(
        (vehicle_lon, vehicle_lat), route_polyline
    )

    # 2. Extract incident points
    incident_points: List[Tuple[float, float]] = []
    geom_type = incident_geometry.get("type", "Point")
    coords = incident_geometry.get("coordinates", [])

    if geom_type == "Point" and len(coords) >= 2:
        incident_points.append((float(coords[0]), float(coords[1])))
    elif geom_type == "LineString" and isinstance(coords, list):
        for pt in coords:
            if isinstance(pt, (list, tuple)) and len(pt) >= 2:
                incident_points.append((float(pt[0]), float(pt[1])))
    elif geom_type == "FeatureCollection":
        for feat in incident_geometry.get("features", []):
            geom = feat.get("geometry", {})
            fcoords = geom.get("coordinates", [])
            if geom.get("type") == "Point" and len(fcoords) >= 2:
                incident_points.append((float(fcoords[0]), float(fcoords[1])))
            elif geom.get("type") == "LineString" and isinstance(fcoords, list):
                for pt in fcoords:
                    if len(pt) >= 2:
                        incident_points.append((float(pt[0]), float(pt[1])))

    if not incident_points:
        incident_points = [(vehicle_lon, vehicle_lat)]

    # 3. Find closest incident intersection point on the route
    min_off_route_dist = float("inf")
    closest_inc_proj = (route_polyline[0][0], route_polyline[0][1])
    best_inc_dist_along = 0.0

    for inc_pt in incident_points:
        dist_off, _, dist_along, proj = project_point_onto_polyline(
            inc_pt, route_polyline
        )
        if dist_off < min_off_route_dist:
            min_off_route_dist = dist_off
            closest_inc_proj = proj
            best_inc_dist_along = dist_along

    # 4. Determine if incident is ahead or behind
    # Tolerance from configuration handles edge noise when vehicle is currently on the hazard point
    distance_along_route = best_inc_dist_along - veh_dist_along
    is_ahead = distance_along_route >= -cfg.downstream_clearance_tolerance_m

    # 5. Kinematic travel time to reach obstruction
    speed_mps = max((vehicle_speed_kmh * 1000.0) / 3600.0, 1.0)
    time_to_impact_s: Optional[float] = None
    if is_ahead:
        remaining_m = max(0.0, distance_along_route)
        time_to_impact_s = remaining_m / speed_mps

    intersection_pt = closest_inc_proj if min_off_route_dist <= effective_buffer else None

    return KinematicProgress(
        is_ahead=is_ahead,
        distance_along_route_m=round(distance_along_route, 2),
        estimated_time_to_impact_s=round(time_to_impact_s, 1)
        if time_to_impact_s is not None
        else None,
        route_intersection_point=intersection_pt,
        closest_point_on_route=closest_inc_proj,
        distance_off_route_m=round(min_off_route_dist, 2),
    )
