import pytest

from tawhiri.prediction.profiles import (
    MAX_SOLVER_TIMESTEP,
    FloatProfile,
    ReverseProfile,
    StandardProfile,
)

PROFILES = [
    StandardProfile(5, 30000, 5),
    FloatProfile(5, 30000, 1000),
    ReverseProfile(5),
]


@pytest.mark.parametrize("profile", PROFILES, ids=lambda p: type(p).__name__)
def test_time_step_is_capped_at_the_maximum(profile):
    assert abs(profile.time_step(3600)) == MAX_SOLVER_TIMESTEP


@pytest.mark.parametrize("profile", PROFILES, ids=lambda p: type(p).__name__)
def test_time_step_follows_a_shorter_interval(profile):
    assert abs(profile.time_step(5)) == 5


def test_reverse_profile_steps_backwards():
    assert ReverseProfile(5).time_step(30) == -30
    assert StandardProfile(5, 30000, 5).time_step(30) == 30
