import math

EARTH_RADIUS_KM = 6371.0088
EARTH_RADIUS_M = EARTH_RADIUS_KM * 1000


def distance_km(latitude_a, longitude_a, latitude_b, longitude_b):
    phi_a, phi_b = math.radians(latitude_a), math.radians(latitude_b)
    delta_phi = phi_b - phi_a
    delta_lambda = math.radians(longitude_b - longitude_a)
    haversine = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi_a) * math.cos(phi_b) * math.sin(delta_lambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(haversine)))


def bearing(latitude_a, longitude_a, latitude_b, longitude_b):
    phi_a, phi_b = math.radians(latitude_a), math.radians(latitude_b)
    delta_lambda = math.radians(longitude_b - longitude_a)
    y = math.sin(delta_lambda) * math.cos(phi_b)
    x = math.cos(phi_a) * math.sin(phi_b) - math.sin(phi_a) * math.cos(phi_b) * math.cos(
        delta_lambda
    )
    return math.degrees(math.atan2(y, x)) % 360


def north_offset_km(latitude, reference_latitude):
    return math.radians(latitude - reference_latitude) * EARTH_RADIUS_KM


def east_offset_km(latitude, longitude, reference_longitude):
    along = wrap_degrees(longitude - reference_longitude)
    return math.radians(along) * math.cos(math.radians(latitude)) * EARTH_RADIUS_KM


def wrap_degrees(angle):
    return (angle + 180) % 360 - 180


def unwrap_longitude(longitude, around):
    return around + wrap_degrees(longitude - around)


def polygon_contains(vertices, latitude, longitude):
    """Ray casting in latitude and longitude, so large polygons are approximate."""
    ring = _continuous_ring(vertices)
    return any(
        _ray_crosses_odd(ring, latitude, longitude + shift) for shift in (-360, 0, 360)
    )


def _continuous_ring(vertices):
    ring = []
    for latitude, longitude in vertices:
        if ring:
            longitude = unwrap_longitude(longitude, ring[-1][1])
        ring.append((latitude, longitude))
    return ring


def _ray_crosses_odd(ring, latitude, longitude):
    inside = False
    for (lat_a, lng_a), (lat_b, lng_b) in zip(ring, ring[1:] + ring[:1], strict=True):
        if (lat_a > latitude) != (lat_b > latitude):
            crossing = lng_a + (latitude - lat_a) / (lat_b - lat_a) * (lng_b - lng_a)
            if longitude < crossing:
                inside = not inside
    return inside


def polygon_edge_distance_km(vertices, latitude, longitude):
    """The distance to the nearest edge, on a flat map centred on the point."""
    scale = math.cos(math.radians(latitude))
    km_per_degree = math.radians(1) * EARTH_RADIUS_KM
    points = [
        (
            (lat - latitude) * km_per_degree,
            wrap_degrees(lng - longitude) * scale * km_per_degree,
        )
        for lat, lng in vertices
    ]
    return min(
        _segment_distance(a, b)
        for a, b in zip(points, points[1:] + points[:1], strict=True)
    )


def _segment_distance(start, end):
    (x_a, y_a), (x_b, y_b) = start, end
    dx, dy = x_b - x_a, y_b - y_a
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return math.hypot(x_a, y_a)
    fraction = max(0.0, min(1.0, -(x_a * dx + y_a * dy) / length_squared))
    return math.hypot(x_a + fraction * dx, y_a + fraction * dy)
