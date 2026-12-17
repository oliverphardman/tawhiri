import json
import secrets
import uuid
from hashlib import sha256
from hmac import compare_digest

_NAMESPACE = uuid.UUID("7d0f2b9e-5a41-4c6e-9b1d-3e8a64c1f052")


def _digest(value):
    text = json.dumps(value, sort_keys=True, separators=(",", ":"))
    return str(uuid.uuid5(_NAMESPACE, text))


def flight_id(profile, parameters, versions, commencement):
    """The same flight, from the same forecast, always has the same identifier."""
    return _digest(["flight", profile, parameters, versions, commencement])


def flight_set_id(flight_ids):
    return _digest(["set", *flight_ids])


def plan_flight_set_id(plan_id):
    return _digest(["plan", plan_id])


def new_plan_id():
    return str(uuid.uuid4())


def new_token():
    return secrets.token_urlsafe(32)


def hash_token(token):
    return sha256(token.encode()).hexdigest()


def token_matches(token, hashed):
    return compare_digest(hash_token(token), hashed)
