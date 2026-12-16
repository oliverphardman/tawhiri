from datetime import UTC, date, datetime, time, timedelta

import pytest

from tawhiri.errors import InvalidRequest
from tawhiri.prediction.schedule import build_schedule

NOW = datetime(2026, 3, 10, 14, 30, tzinfo=UTC)


def commencements(interval=None, **window):
    return [
        datetime.fromtimestamp(t, UTC).strftime("%d %H:%M")
        for t in build_schedule(NOW, **window).commencements(interval)
    ]


def test_nothing_given_commences_now():
    assert commencements() == ["10 14:30"]


def test_today_alone_commences_now():
    assert commencements(start_date=NOW.date()) == ["10 14:30"]


def test_future_date_alone_commences_at_midnight():
    assert commencements(start_date=date(2026, 3, 12)) == ["12 00:00"]


def test_date_range_is_continuous_and_includes_the_whole_end_date():
    result = commencements(
        start_date=date(2026, 3, 12), end_date=date(2026, 3, 13), interval=43200
    )

    assert result == ["12 00:00", "12 12:00", "13 00:00", "13 12:00"]


def test_end_date_without_start_date_runs_from_now():
    assert commencements(end_date=date(2026, 3, 10), interval=14400) == [
        "10 14:30",
        "10 18:30",
        "10 22:30",
    ]


def test_start_time_alone_is_an_exact_time_today():
    assert commencements(start_time=time(16)) == ["10 16:00"]


def test_the_current_minute_is_not_in_the_past():
    schedule = build_schedule(NOW.replace(second=45), start_time=time(14, 30))

    assert schedule.commencements() == [NOW.timestamp()]


@pytest.mark.parametrize(
    "window, parameter",
    [
        ({"start_date": date(2026, 3, 9)}, "commence_window_start_date"),
        (
            {"start_date": date(2026, 3, 9), "start_time": time(16)},
            "commence_window_start_date",
        ),
        ({"start_time": time(14, 29)}, "commence_window_start_time"),
        (
            {"start_time": time(9), "end_time": time(18)},
            "commence_window_start_time",
        ),
    ],
)
def test_past_commencement_is_invalid(window, parameter):
    with pytest.raises(InvalidRequest) as error:
        commencements(**window)

    assert error.value.parameter == parameter


def test_start_time_repeats_daily():
    result = commencements(start_time=time(16), end_date=date(2026, 3, 11), interval=3600)

    assert result == ["10 16:00", "11 16:00"]


def test_daily_window_includes_its_end():
    result = commencements(
        start_time=time(16), end_time=time(17), end_date=date(2026, 3, 11)
    )

    assert result == ["10 16:00", "10 17:00", "11 16:00", "11 17:00"]


def test_daily_window_may_cross_midnight():
    assert commencements(start_time=time(23), end_time=time(1)) == [
        "10 23:00",
        "11 00:00",
        "11 01:00",
    ]


@pytest.mark.parametrize(
    "window",
    [
        {"end_time": time(10)},
        {"end_date": date(2026, 3, 9)},
        {"start_time": time(16), "end_time": time(16), "interval": 300},
    ],
)
def test_invalid_windows(window):
    with pytest.raises(InvalidRequest):
        commencements(**window)


@pytest.mark.parametrize(
    "window, parameter",
    [
        ({"start_date": date(2026, 3, 25)}, "commence_window_start_date"),
        ({"end_date": date(2026, 3, 24)}, "commence_window_end_date"),
        (
            {"start_time": time(14, 31), "end_date": date(2026, 3, 24)},
            "commence_window_end_date",
        ),
    ],
)
def test_window_beyond_the_limit_is_invalid(window, parameter):
    with pytest.raises(InvalidRequest) as error:
        build_schedule(NOW, **window)

    assert error.value.parameter == parameter


def test_window_may_reach_the_limit():
    schedule = build_schedule(NOW, start_time=time(14, 30), end_date=date(2026, 3, 24))

    assert schedule.end == NOW + timedelta(days=14)


def test_the_limit_is_configurable():
    with pytest.raises(InvalidRequest):
        build_schedule(NOW, start_date=date(2026, 3, 12), max_window=timedelta(days=1))
