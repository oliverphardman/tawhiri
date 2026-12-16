"""Cache-Control values. Browsers revalidate, as they cannot be invalidated."""

PERMANENT = "public, max-age=0, s-maxage=31536000"
# Bounds how long a missed invalidation or an ageing forecast goes unnoticed.
HOURLY = "public, max-age=0, s-maxage=3600"
NEVER = "no-store"
