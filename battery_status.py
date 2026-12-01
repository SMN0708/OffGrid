"""Offline battery status helper for OffGrid."""


def get_battery_health(level_percent: int) -> str:
    """Return a human-readable battery health state for offline resilience."""
    if level_percent >= 60:
        return "healthy"
    if level_percent >= 20:
        return "low"
    return "critical"
