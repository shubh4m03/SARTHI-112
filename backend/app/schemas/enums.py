"""Shared enums."""

from enum import StrEnum

# ---------------------------------------------------------------- shared enums


class Status(StrEnum):
    """Verification status of one claimed field."""

    VERIFIED = "VERIFIED"  # independent evidence agrees
    CORROBORATED = "CORROBORATED"  # two of the user's own sources agree
    USER_CONFIRMED = "USER_CONFIRMED"
    UNCONFIRMED = "UNCONFIRMED"
    CONFLICT = "CONFLICT"
    MISSING = "MISSING"


class IncidentType(StrEnum):
    """Kind of incident a witness report describes."""

    ROAD_CRASH = "ROAD_CRASH"
    FIRE = "FIRE"
    FLOOD = "FLOOD"
    BUILDING_COLLAPSE = "BUILDING_COLLAPSE"
    MEDICAL = "MEDICAL"
    ELECTRICAL = "ELECTRICAL"
    VIOLENCE_THREAT = "VIOLENCE_THREAT"
    OTHER = "OTHER"
    UNKNOWN = "UNKNOWN"


class ConditionCode(StrEnum):
    """Victim conditions and scene hazards a report or image can mention."""

    BLEEDING = "BLEEDING"
    HEAVY_BLEEDING = "HEAVY_BLEEDING"
    UNCONSCIOUS = "UNCONSCIOUS"
    NOT_BREATHING = "NOT_BREATHING"
    TRAPPED = "TRAPPED"
    BURNS = "BURNS"
    FRACTURE_SUSPECTED = "FRACTURE_SUSPECTED"
    SMOKE = "SMOKE"
    FIRE_SPREADING = "FIRE_SPREADING"
    WATER_RISING = "WATER_RISING"
    PERSON_IN_WATER = "PERSON_IN_WATER"
    ELECTRIC_HAZARD = "ELECTRIC_HAZARD"
    MOVING_TRAFFIC = "MOVING_TRAFFIC"
    CROWD = "CROWD"
    OTHER = "OTHER"


class Hazard(StrEnum):
    """Hazards an official CAP alert (or a forwarded message) can be about."""

    FLOOD = "FLOOD"
    HEAVY_RAIN = "HEAVY_RAIN"
    DAM_RELEASE = "DAM_RELEASE"
    CYCLONE = "CYCLONE"
    EARTHQUAKE = "EARTHQUAKE"
    FIRE = "FIRE"
    HEATWAVE = "HEATWAVE"
    LANDSLIDE = "LANDSLIDE"
    CHEMICAL = "CHEMICAL"
    EPIDEMIC = "EPIDEMIC"  # disease outbreak: containment zone, lockdown, testing camp
    OTHER = "OTHER"
    UNKNOWN = "UNKNOWN"


class ClaimDirection(StrEnum):
    """Which way a forward pushes people: take precautions, or relax them."""

    PROTECTIVE = "PROTECTIVE"  # warn, restrict, evacuate, stay home, avoid
    RELAXING = "RELAXING"  # lifted, cancelled, all clear, safe now, back to normal
    UNKNOWN = "UNKNOWN"
