from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from tawhiri import limits
from tawhiri.api.fields import Latitude, Longitude
from tawhiri.planning import geometry

MAX_RADIUS_KM = 20_000


class Point(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: Latitude
    longitude: Longitude


STAGE_REFERENCES = ("launch", "burst", "landing")
Reference = Literal[*STAGE_REFERENCES] | Point


class Circle(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shape: Literal["circle"]
    center: Reference = Field(
        "launch", description="The launch, burst or landing point, or a fixed point."
    )
    min_km: float = Field(0, ge=0, le=MAX_RADIUS_KM, allow_inf_nan=False)
    max_km: float = Field(gt=0, le=MAX_RADIUS_KM, allow_inf_nan=False)

    @model_validator(mode="after")
    def _ordered(self):
        if self.min_km >= self.max_km:
            raise ValueError("min_km must be less than max_km.")
        return self

    def contains(self, latitude, longitude, track):
        return self.min_km <= self._distance(latitude, longitude, track) <= self.max_km

    def edge_distance_km(self, latitude, longitude, track):
        distance = self._distance(latitude, longitude, track)
        edges = [abs(distance - self.max_km)]
        if self.min_km > 0:
            edges.append(abs(distance - self.min_km))
        return min(edges)

    def _distance(self, latitude, longitude, track):
        return geometry.distance_km(*track.locate(self.center), latitude, longitude)


class Polygon(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shape: Literal["polygon"]
    vertices: list[Point] = Field(min_length=3, max_length=limits.MAX_POLYGON_VERTICES)

    def contains(self, latitude, longitude, track):
        return geometry.polygon_contains(self._corners, latitude, longitude)

    def edge_distance_km(self, latitude, longitude, track):
        return geometry.polygon_edge_distance_km(self._corners, latitude, longitude)

    @property
    def _corners(self):
        return [(vertex.latitude, vertex.longitude) for vertex in self.vertices]


Region = Annotated[Circle | Polygon, Field(discriminator="shape")]
