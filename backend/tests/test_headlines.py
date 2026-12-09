"""Live Bulletin headlines: rule drafts, moderation, derived status, feed, console auth."""

import asyncio
from collections.abc import AsyncIterator
from datetime import timedelta

import pytest

from app.domain.cards import hash_card_id
from app.headlines.draft import NO_LOCATION, build_draft
from app.headlines.models import (
    Headline,
    HeadlineKind,
    HeadlinePriority,
    Moderation,
    ModerationEntry,
)
from app.headlines.seed import seed_headlines
from app.repo import MemoryRepo, SqliteRepo, now_utc
from app.schemas import (
    FirstAid,
    GeoPoint,
    IncidentCard,
    IncidentType,
    Priority,
    Status,
    StoredCard,
    VerificationCheck,
)
from tests.conftest import CONSOLE

XSS = "<script>alert(1)</script>"


def vc(field: str, claim: str, status: Status, sources: list, **ev: object) -> VerificationCheck:
    return VerificationCheck(
        field=field, claim=claim, status=status, sources=sources, reason="r", evidence=ev
    )


def incident(
    *, place: str | None = "LPU main gate", gps: GeoPoint | None = None, fields=None
) -> IncidentCard:
    default = [
        vc(
            "incident_type",
            "ROAD_CRASH",
            Status.CORROBORATED,
            ["text", "image"],
            value="ROAD_CRASH",
            grounded=True,
        ),
        vc(
            "location",
            place or "",
            Status.UNCONFIRMED,
            ["text"],
            place=place,
            grounded=place is not None,
        ),
        vc("people_involved", "2", Status.UNCONFIRMED, ["text"], value=2, grounded=True),
        vc(
            "condition:MOVING_TRAFFIC",
            "traffic",
            Status.CORROBORATED,
            ["text", "image"],
            value="MOVING_TRAFFIC",
            grounded=True,
        ),
        vc(
            "condition:BLEEDING",
            "bleeding",
            Status.CONFLICT,
            ["text", "image"],
            value="BLEEDING",
            grounded=True,
        ),
        vc(
            "hazard:FIRE_SPREADING",
            "fire",
            Status.UNCONFIRMED,
            ["image"],
            value="FIRE_SPREADING",
            grounded=False,
        ),
        vc("condition:TRAPPED", "trapped", Status.UNCONFIRMED, [], value="TRAPPED", grounded=False),
    ]
    return IncidentCard(
        incident_type=IncidentType.ROAD_CRASH,
        priority=Priority.HIGH,
        fields=default if fields is None else fields,
        operator_script={"en": "Caller reports a crash at secret-street 12, phone 98765"},
        first_aid=FirstAid(id="x", attribution={}, steps={}),
        location=gps,
        generated_at=now_utc(),
    )


def store_card(repo: MemoryRepo, card_id: str, card: IncidentCard, **extra: object) -> None:
    now = now_utc()
    stored = StoredCard(
        id_hash=hash_card_id(card_id),
        kind="witness",
        created_at=now,
        expire_at=now + timedelta(hours=24),
        witness=card,
        **extra,  # type: ignore[arg-type]
    )
    asyncio.run(repo.put_card(stored))


def feed(client):
    r = client.get("/api/headlines")
    assert r.status_code == 200
    return r.json()


def by_id(items, hid):
    return next(i for i in items if i["id"] == hid)


# ---------------------------------------------------------------- rule-based draft


def test_draft_uses_only_usable_facts():
    title, summary, place, itype, prio, checks = build_draft(
        incident(gps=GeoPoint(lat=31.256789, lng=75.703123, accuracy_m=10))
    )
    assert title == "Road crash near LPU main gate"
    assert place == "LPU main gate"
    assert summary == "2 people involved (reported) · moving traffic"
    for excluded in ("bleeding", "fire", "trapped", "secret", "98765", "31.2567"):
        assert excluded not in (title + summary).lower()
    assert itype == "ROAD_CRASH" and prio is HeadlinePriority.HIGH
    assert {"field": "condition:BLEEDING", "status": "CONFLICT"} in [c.model_dump() for c in checks]


def test_draft_rounds_gps_and_labels_reported_type():
    fields = [
        vc("incident_type", "FIRE", Status.UNCONFIRMED, ["text"], value="FIRE", grounded=True),
        vc("location", "", Status.VERIFIED, ["gps"], place=None, grounded=False),
    ]
    card = incident(place=None, gps=GeoPoint(lat=31.256789, lng=75.703123), fields=fields)
    title, summary, place, itype, _, _ = build_draft(card)
    assert place == "31.26,75.70"
    assert title == "Fire reported near 31.26,75.70"
    assert summary == "No other details confirmed."
    assert itype == "FIRE"


def test_draft_without_location_or_type():
    fields = [vc("incident_type", "", Status.MISSING, [], grounded=False)]
    title, _, place, itype, _, _ = build_draft(incident(place=None, fields=fields))
    assert place == NO_LOCATION
    assert title == "Incident reported"
    assert itype is None


def test_draft_conflicting_type_is_generic():
    fields = [
        vc(
            "incident_type", "FIRE", Status.CONFLICT, ["text", "image"], value="FIRE", grounded=True
        ),
        vc("people_involved", "1", Status.VERIFIED, ["text"], value=1, grounded=True),
    ]
    title, summary, _, itype, _, _ = build_draft(incident(place=None, fields=fields))
    assert title == "Incident reported" and itype is None
    assert summary == "1 person involved"


# ---------------------------------------------------------------- seeded feed + chains


def test_seed_feed_statuses(client):
    body = feed(client)
    assert body["edition"] == 4
    items = body["items"]
    assert [i["status"] for i in items][:3] == ["VERIFIED"] * 3
    camp = by_id(items, "seed-camp-zone-b")
    assert camp["status"] == "SUPERSEDED"
    assert camp["replaced_by"]["title"].startswith("SIMULATED: testing camp moved")
    assert items[-1]["id"] == "seed-camp-zone-b"
    flood = by_id(items, "seed-flood-ludhiana")
    assert flood["authority_label"] == "Demo DDMA (SIMULATED)" and flood["simulated"] is True
    community = by_id(items, "seed-community-example")
    assert community["kind"] == "COMMUNITY" and "Example · simulated" in community["summary"]
    assert all(i["linked_card_id"] is None for i in items)
    # VERIFIED ordered by priority
    ranks = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    verified = [ranks[i["priority"]] for i in items if i["status"] == "VERIFIED"]
    assert verified == sorted(verified)
    assert body["earlier"] == []


def test_status_follows_chain_update_and_cancel(client):
    r = client.post(
        "/api/console/chains/pb-flood-ludhiana/update",
        json={"headline": "Flood: evacuate Phillaur now"},
        headers=CONSOLE,
    )
    assert r.status_code == 200
    r = client.post("/api/console/chains/pb-rain-jalandhar/cancel", json={}, headers=CONSOLE)
    assert r.status_code == 200
    items = feed(client)["items"]
    flood = by_id(items, "seed-flood-ludhiana")
    assert flood["status"] == "SUPERSEDED"
    assert flood["replaced_by"] == {"title": "Flood: evacuate Phillaur now"}
    rain = by_id(items, "seed-rain-jalandhar")
    assert rain["status"] == "REVOKED" and rain["replaced_by"] is None
    # reset restores the demo
    client.post("/api/console/reset", headers=CONSOLE)
    assert by_id(feed(client)["items"], "seed-flood-ludhiana")["status"] == "VERIFIED"


def test_seed_is_idempotent(repo):
    now = now_utc()
    assert asyncio.run(seed_headlines(repo, now)) == 1  # only the unlinked example: no chains
    assert asyncio.run(seed_headlines(repo, now)) == 0


def test_expired_goes_to_earlier(client, repo):
    now = now_utc()
    h = Headline(
        id="old",
        kind=HeadlineKind.OFFICIAL,
        title="Old notice",
        priority=HeadlinePriority.LOW,
        moderation=Moderation.APPROVED,
        submitted_at=now - timedelta(seconds=2),
        approved_at=now - timedelta(seconds=2),
        expires_at=now - timedelta(seconds=1),
    )
    asyncio.run(repo.put_headline(h))
    body = feed(client)
    assert body["edition"] == 5
    assert [e["id"] for e in body["earlier"]] == ["old"]
    assert body["earlier"][0]["status"] == "EXPIRED"
    assert "old" not in [i["id"] for i in body["items"]]


def test_etag_304(client):
    r = client.get("/api/headlines")
    etag = r.headers["etag"]
    assert etag.startswith('W/"') and r.headers["cache-control"] == "no-cache"
    r2 = client.get("/api/headlines", headers={"If-None-Match": etag})
    assert r2.status_code == 304
    client.post(
        "/api/console/headlines",
        json={"title": "New", "priority": "HIGH", "expires_in_min": 60},
        headers=CONSOLE,
    )
    assert client.get("/api/headlines", headers={"If-None-Match": etag}).status_code == 200


# ---------------------------------------------------------------- submit + moderation


def test_submit_moderation_flow(client, repo):
    store_card(repo, "card-aaaaaaaaaa", incident())
    store_card(repo, "card-bbbbbbbbbb", incident(place=None))
    r = client.post("/api/headlines/submit", json={"card_id": "card-aaaaaaaaaa"})
    assert r.status_code == 202
    hid = r.json()["id"]
    assert r.json()["moderation"] == "PENDING"
    assert (
        client.post("/api/headlines/submit", json={"card_id": "card-aaaaaaaaaa"}).status_code == 409
    )
    other = client.post("/api/headlines/submit", json={"card_id": "card-bbbbbbbbbb"}).json()["id"]

    # PENDING is never public
    public = feed(client)
    assert hid not in [i["id"] for i in public["items"] + public["earlier"]]
    assert public["edition"] == 4

    pending = client.get("/api/console/headlines?moderation=PENDING", headers=CONSOLE).json()
    row = by_id(pending["items"], hid)
    assert row["title"] == "Road crash near LPU main gate"
    assert row["moderation"] == "PENDING"
    assert {"field": "location", "status": "UNCONFIRMED"} in row["draft_checks"]

    r = client.post(
        f"/api/console/headlines/{hid}/approve", json={"expires_in_min": 30}, headers=CONSOLE
    )
    assert r.status_code == 200 and r.json()["status"] == "VERIFIED"
    assert client.post(f"/api/console/headlines/{hid}/approve", headers=CONSOLE).status_code == 409
    r = client.post(
        f"/api/console/headlines/{other}/reject", json={"note": "duplicate"}, headers=CONSOLE
    )
    assert r.status_code == 204

    public = feed(client)
    ids = [i["id"] for i in public["items"]]
    assert hid in ids and other not in ids
    assert public["edition"] == 5
    approved = by_id(public["items"], hid)
    assert approved["kind"] == "COMMUNITY" and approved["resolved_by_reporter"] is False
    rejected = client.get("/api/console/headlines?moderation=REJECTED", headers=CONSOLE).json()
    assert by_id(rejected["items"], other)["moderation_note"] == "duplicate"
    log = asyncio.run(repo.list_moderation())
    assert [(e.action, e.headline_id) for e in log] == [("APPROVE", hid), ("REJECT", other)]
    assert all(e.authority_label == "Demo DDMA (SIMULATED)" for e in log)


def test_submit_unknown_and_check_cards_404(client, repo):
    assert (
        client.post("/api/headlines/submit", json={"card_id": "nope-nope-nope"}).status_code == 404
    )
    assert client.post("/api/headlines/submit", json={"card_id": "short"}).status_code == 404
    assert client.post("/api/console/headlines/zzz/approve", headers=CONSOLE).status_code == 404


def test_submit_rate_limited(client):
    codes = [
        client.post("/api/headlines/submit", json={"card_id": f"unknown-card-{i}"}).status_code
        for i in range(4)
    ]
    assert codes == [404, 404, 404, 429]


def test_resolved_by_reporter(client, repo):
    store_card(repo, "card-cccccccccc", incident(), closed_at=now_utc())
    hid = client.post("/api/headlines/submit", json={"card_id": "card-cccccccccc"}).json()["id"]
    client.post(f"/api/console/headlines/{hid}/approve", headers=CONSOLE)
    assert by_id(feed(client)["items"], hid)["resolved_by_reporter"] is True


# ---------------------------------------------------------------- console


def test_console_requires_token(client):
    assert client.get("/api/console/headlines").status_code == 401
    assert client.post("/api/console/headlines/x/approve").status_code == 401
    assert client.post("/api/console/headlines/x/reject", json={"note": ""}).status_code == 401
    assert client.post("/api/console/headlines", json={"title": "x"}).status_code == 401
    bad = {"Authorization": "Bearer wrong-token-wrong-token"}
    assert client.get("/api/console/headlines", headers=bad).status_code == 401


def test_console_create_xss_verbatim_and_capped(client):
    title = XSS + "x" * 300
    r = client.post(
        "/api/console/headlines",
        json={
            "title": title,
            "summary": "s" * 400,
            "locality_text": "l" * 100,
            "priority": "CRITICAL",
            "expires_in_min": 60,
            "linked_chain_id": "zone-b-containment",
        },
        headers=CONSOLE,
    )
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == ("SIMULATED: " + title)[:120]
    assert body["title"].startswith("SIMULATED: " + XSS)
    assert len(body["summary"]) == 280 and len(body["locality_text"]) == 80
    assert body["kind"] == "OFFICIAL" and body["authority_label"] == "Demo DDMA (SIMULATED)"
    first = feed(client)["items"][0]
    assert first["title"].startswith(
        "SIMULATED: " + XSS
    )  # JSON string; escaping is the client's job
    assert (
        client.post(
            "/api/console/headlines",
            json={"title": "x", "expires_in_min": 5, "priority": "LOW"},
            headers=CONSOLE,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/console/headlines",
            json={"title": "x", "expires_in_min": 60, "linked_chain_id": "missing"},
            headers=CONSOLE,
        ).status_code
        == 404
    )


# ---------------------------------------------------------------- storage parity


@pytest.fixture(params=["memory", "sqlite"])
async def repo_impl(request, tmp_path) -> AsyncIterator[MemoryRepo | SqliteRepo]:
    if request.param == "memory":
        yield MemoryRepo()
    else:
        r = SqliteRepo(tmp_path / "sarthi.db")
        yield r
        r.close()


def row(hid: str, card_hash: str | None, expires_in: timedelta) -> Headline:
    now = now_utc()
    return Headline(
        id=hid,
        kind=HeadlineKind.COMMUNITY,
        title="t",
        priority=HeadlinePriority.MEDIUM,
        moderation=Moderation.PENDING,
        submitted_at=now,
        expires_at=now + expires_in,
        linked_card_hash=card_hash,
    )


async def test_repo_headlines_parity(repo_impl):
    assert await repo_impl.add_headline_for_card(row("a", "h1", timedelta(hours=1)))
    assert not await repo_impl.add_headline_for_card(row("b", "h1", timedelta(hours=1)))
    await repo_impl.put_headline(row("c", None, -timedelta(days=2)))
    got = await repo_impl.get_headline("a")
    assert got is not None and got.linked_card_hash == "h1"
    assert await repo_impl.get_headline("zz") is None
    assert [h.id for h in await repo_impl.list_headlines()] == ["a", "c"]
    now = now_utc()
    await repo_impl.append_moderation(
        ModerationEntry(
            action="APPROVE", headline_id="a", at=now - timedelta(days=8), authority_label="x"
        )
    )
    await repo_impl.append_moderation(
        ModerationEntry(action="REJECT", headline_id="a", at=now, authority_label="x")
    )
    assert await repo_impl.purge_expired(now) == 2
    assert [h.id for h in await repo_impl.list_headlines()] == ["a"]
    assert [e.action for e in await repo_impl.list_moderation()] == ["REJECT"]
