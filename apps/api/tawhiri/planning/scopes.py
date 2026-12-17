from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from tawhiri import limits
from tawhiri.api.fields import CalendarDate, UtcTime

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


class StageMoment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: Literal["launch", "burst", "land"]
    offset: float = Field(
        0,
        ge=-limits.MAX_MOMENT_OFFSET,
        le=limits.MAX_MOMENT_OFFSET,
        allow_inf_nan=False,
        description="Seconds after the stage. Negative is before it.",
    )

    def time(self, track):
        return track.stage_time(self.stage) + self.offset


class RelativeWhen(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["relative"]
    start: StageMoment
    end: StageMoment | None = Field(
        None, description="Without it, the condition applies at the start moment only."
    )

    def samples(self, track):
        start = self.start.time(track)
        if self.end is None:
            return [track.at(start)]
        return track.between(start, self.end.time(track))


class AbsoluteWhen(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["absolute"]
    start_time: UtcTime
    end_time: UtcTime = Field(description="Crosses midnight if before start_time.")
    dates: list[CalendarDate] | None = Field(
        None, description="Without dates or weekdays, every day applies."
    )
    weekdays: list[Weekday] | None = None

    def samples(self, track):
        return [sample for sample in track.samples if self._applies(sample.time)]

    def _applies(self, timestamp):
        moment = datetime.fromtimestamp(timestamp, UTC)
        if self.dates is not None and moment.date() not in self.dates:
            return False
        if self.weekdays is not None and WEEKDAYS[moment.weekday()] not in self.weekdays:
            return False
        minutes = moment.hour * 60 + moment.minute + moment.second / 60
        start = self.start_time.hour * 60 + self.start_time.minute
        end = self.end_time.hour * 60 + self.end_time.minute
        if start <= end:
            return start <= minutes <= end
        return minutes >= start or minutes <= end


When = Annotated[RelativeWhen | AbsoluteWhen, Field(discriminator="kind")]
