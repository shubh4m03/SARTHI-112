"""Demo headlines.

Three SIMULATED official notices linked to the demo chains and one example community
headline. Idempotent: a seed row is rewritten only when missing or expired.
"""

from datetime import datetime, timedelta

from app.domain.registry import derive_status
from app.domain.simulated import simulated
from app.headlines.models import (
    DEMO_AUTHORITY,
    Headline,
    HeadlineKind,
    HeadlinePriority,
    Moderation,
)
from app.repo import Repo

SEED_TTL = timedelta(hours=12)

# (id, chain_id, linked version, priority, title, summary, locality)
OFFICIAL = (
    (
        "seed-flood-ludhiana",
        "pb-flood-ludhiana",
        1,
        HeadlinePriority.HIGH,
        "Flood warning: Sutlej rising near Ludhiana",
        "Move to higher ground. Stay away from the river banks. Simulated demo notice.",
        "Ludhiana, along the Sutlej",
    ),
    (
        "seed-camp-zone-b",
        "zone-b-testing-camp",
        1,  # written against v1; the seeded UPDATE supersedes it
        HeadlinePriority.MEDIUM,
        "Free testing camp at Shanti Nagar Community Hall, Zone B",
        "Free testing for fever and breathing trouble, 9 am to 5 pm. Simulated demo notice.",
        "Zone B (simulated)",
    ),
    (
        "seed-rain-jalandhar",
        "pb-rain-jalandhar",
        2,
        HeadlinePriority.LOW,
        "Very heavy rain in Jalandhar and Phagwara",
        "Avoid NH-44 underpasses. Do not drive through water. Simulated demo notice.",
        "Jalandhar and Phagwara",
    ),
)


def seed_rows(now: datetime) -> list[Headline]:
    """Build the approved SIMULATED demo headlines, expiring SEED_TTL after `now`."""
    rows = [
        Headline(
            id=hid,
            kind=HeadlineKind.OFFICIAL,
            title=simulated(title),
            summary=summary,
            locality_text=place,
            priority=prio,
            moderation=Moderation.APPROVED,
            submitted_at=now,
            approved_at=now,
            expires_at=now + SEED_TTL,
            authority_label=DEMO_AUTHORITY,
            simulated=True,
            linked_chain_id=chain_id,
            linked_version=version,
            seed=True,
        )
        for hid, chain_id, version, prio, title, summary, place in OFFICIAL
    ]
    rows.append(
        Headline(
            id="seed-community-example",
            kind=HeadlineKind.COMMUNITY,
            title=simulated("Road crash reported near LPU main gate"),
            summary="Example · simulated. 2 people involved (reported) · moving traffic",
            locality_text="LPU main gate",
            incident_type="ROAD_CRASH",
            priority=HeadlinePriority.HIGH,
            moderation=Moderation.APPROVED,
            submitted_at=now,
            approved_at=now,
            expires_at=now + SEED_TTL,
            authority_label="Example · simulated",
            simulated=True,
            seed=True,
        )
    )
    return rows


async def seed_headlines(repo: Repo, now: datetime, *, force: bool = False) -> int:
    """Write demo headlines that are missing or expired (all with `force`).

    Rows linked to a chain that does not exist are skipped. Returns rows written.
    """
    written = 0
    for row in seed_rows(now):
        current = await repo.get_headline(row.id)
        if row.linked_chain_id is not None:
            chain = await repo.get_chain(row.linked_chain_id)
            status = derive_status(chain, now) if chain is not None else None
            if status is None:
                continue  # never link a notice to a missing chain
        if force or current is None or current.expires_at <= now:
            await repo.put_headline(row)
            written += 1
    return written
