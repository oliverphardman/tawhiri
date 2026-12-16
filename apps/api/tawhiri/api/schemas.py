from datetime import datetime

from pydantic import BaseModel, Field


class TrajectoryPoint(BaseModel):
    datetime: datetime
    latitude: float
    longitude: float = Field(description="-180 to 180")
    altitude: float = Field(description="Metres above sea level")


class Trajectory(BaseModel):
    apex: int | None = Field(
        description="Index of the point where ascent turns to descent, or null."
    )
    points: list[TrajectoryPoint]


class PredictionError(BaseModel):
    title: str
    detail: str


class PredictionEntry(BaseModel):
    commence_datetime: datetime
    trajectory: Trajectory | None = Field(None, description="Absent if it failed.")
    error: PredictionError | None = Field(None, description="Present if it failed.")
    warnings: list[str]


class Output(BaseModel):
    predictions: list[PredictionEntry]
    attributions: list[str] = Field(
        description="Credit required by the licences of the data used."
    )


class PredictionResponse(BaseModel):
    params: dict[str, str | int | float | bool | dict[str, str]] | None = Field(
        None, description="Present when include_params is true."
    )
    output: Output


class ElevationResponse(BaseModel):
    latitude: float
    longitude: float
    altitude: float


class ForecastDataset(BaseModel):
    provider: str
    dataset: datetime = Field(description="Run time of the latest forecast.")
    version: str = Field(description="Give this in dataset_versions to reuse the data.")
    forecast_start: datetime
    forecast_end: datetime
    stale: bool


class DatasetResponse(BaseModel):
    datasets: list[ForecastDataset]


class ParameterError(BaseModel):
    parameter: str
    message: str


class Problem(BaseModel):
    type: str = "about:blank"
    title: str
    status: int
    detail: str
    errors: list[ParameterError] | None = None
