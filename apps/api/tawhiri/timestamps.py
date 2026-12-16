from datetime import UTC, datetime


def format_datetime(value):
    text = value.astimezone(UTC).isoformat(timespec="milliseconds")
    return text.replace("+00:00", "Z").replace(".000Z", "Z")


def format_timestamp(timestamp):
    return format_datetime(datetime.fromtimestamp(timestamp, UTC))
