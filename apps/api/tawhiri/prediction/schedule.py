from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from tawhiri import limits
from tawhiri.errors import InvalidRequest

_DAY = 86400


@dataclass(frozen=True)
class CommencementSchedule:
    first_window: datetime
    window_length: int
    window_count: int = 1
    includes_window_end: bool = True
    is_bounded: bool = False

    @property
    def end(self):
        return self.first_window + timedelta(
            days=self.window_count - 1, seconds=self.window_length
        )

    def commencements(self, interval=None):
        total = self.window_length * self.window_count
        if interval is not None and self.is_bounded and interval > total:
            raise InvalidRequest(
                f"Must not exceed the {total} seconds covered by the commencement "
                "window.",
                "commence_interval",
            )
        interval = interval or limits.DEFAULT_COMMENCE_INTERVAL
        last_offset = self.window_length
        if not self.includes_window_end:
            last_offset = max(last_offset - 1, 0)
        per_window = last_offset // interval + 1
        if per_window * self.window_count > limits.MAX_COMMENCEMENTS:
            raise InvalidRequest(
                f"The request needs {per_window * self.window_count} predictions; "
                f"the limit is {limits.MAX_COMMENCEMENTS}. Shorten the window or "
                "increase commence_interval."
            )
        start = self.first_window.timestamp()
        return [
            start + window * _DAY + index * interval
            for window in range(self.window_count)
            for index in range(per_window)
        ]


def require_within_window(moment, now, max_window, parameter):
    if moment - now > max_window:
        raise InvalidRequest(f"Must be within {max_window.days} days of now.", parameter)


def build_schedule(
    now: datetime,
    start_date: date | None = None,
    end_date: date | None = None,
    start_time: time | None = None,
    end_time: time | None = None,
    max_window: timedelta = timedelta(days=limits.DEFAULT_MAX_WINDOW_DAYS),
) -> CommencementSchedule:
    if end_time is not None and start_time is None:
        raise InvalidRequest(
            "Required when commence_window_end_time is given.",
            "commence_window_start_time",
        )
    first_date = start_date or now.date()
    if end_date is not None and end_date < first_date:
        raise InvalidRequest(
            "Must not be before the start of the window.", "commence_window_end_date"
        )
    if start_time is None:
        schedule = _continuous_schedule(now, first_date, end_date)
    else:
        schedule = _daily_schedule(
            first_date, end_date or first_date, start_time, end_time
        )
    if schedule.first_window < now.replace(second=0, microsecond=0):
        raise InvalidRequest(
            "Must not be in the past.",
            "commence_window_start_date"
            if first_date < now.date()
            else "commence_window_start_time",
        )
    require_within_window(
        schedule.end,
        now,
        max_window,
        "commence_window_end_date" if end_date else "commence_window_start_date",
    )
    return schedule


def _midnight(day):
    return datetime.combine(day, time(), UTC)


def _continuous_schedule(now, first_date, end_date):
    start = now if first_date == now.date() else _midnight(first_date)
    if end_date is None:
        return CommencementSchedule(start, window_length=0)
    end = _midnight(end_date) + timedelta(days=1)
    return CommencementSchedule(
        start,
        window_length=int((end - start).total_seconds()),
        includes_window_end=False,
        is_bounded=True,
    )


def _daily_schedule(first_date, last_date, start_time, end_time):
    start = datetime.combine(first_date, start_time, UTC)
    length = 0
    if end_time is not None:
        end = datetime.combine(first_date, end_time, UTC)
        length = int((end - start).total_seconds()) % _DAY
    return CommencementSchedule(
        start,
        window_length=length,
        window_count=(last_date - first_date).days + 1,
        is_bounded=end_time is not None,
    )
