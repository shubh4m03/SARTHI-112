"""Console + shared card: the live revocation path, ETag/304, auth."""

import asyncio
from datetime import timedelta

from app.domain.cards import new_card_id
from app.repo import now_utc
from app.schemas import CheckSnapshot, StoredCard
from tests.conftest import CONSOLE


def _store_check_card(
    repo,
    chain_id="pb-flood-ludhiana",
    *,
    expired=False,
    fail_closed=False,
    reasons=("hazard_match",),
):
    card_id, id_hash = new_card_id()
    now = now_utc()
    card = StoredCard(
        id_hash=id_hash,
        kind="check",
        created_at=now,
        expire_at=now + timedelta(hours=-1 if expired else 24),
        check=CheckSnapshot(
            claim_fields=[], chain_id=chain_id, fail_closed=fail_closed, match_reasons=list(reasons)
        ),
    )
    asyncio.run(repo.put_card(card))
    return card_id


def test_console_requires_token(client):
    assert client.get("/api/console/chains").status_code == 401
    bad = {"Authorization": "Bearer wrong"}
    assert client.get("/api/console/chains", headers=bad).status_code == 401
    assert client.post("/api/console/chains/pb-flood-ludhiana/cancel", json={}).status_code == 401


def test_console_lists_seeded_chains(client):
    r = client.get("/api/console/chains", headers=CONSOLE)
    assert r.status_code == 200
    states = {c["chain_id"]: c["state"] for c in r.json()}
    assert states["pb-flood-ludhiana"] == "ACTIVE"
    assert states["pb-bhakra-release"] == "CANCELLED"
    assert all(c["demo_sample"] for c in r.json())


def test_revocation_changes_shared_card(client, repo):
    """The never-cut demo: console UPDATE then CANCEL changes what the shared link shows."""
    card_id = _store_check_card(repo)
    r1 = client.get(f"/api/cards/{card_id}")
    assert r1.status_code == 200
    etag = r1.headers["etag"]
    assert r1.json()["verdict"] == "OFFICIAL_ACTIVE"
    assert r1.json()["risk"]["action"] == "FOLLOW_OFFICIAL"
    assert r1.json()["call_112"] == "tel:112"

    # Unchanged -> 304, empty body.
    r2 = client.get(f"/api/cards/{card_id}", headers={"If-None-Match": etag})
    assert r2.status_code == 304
    assert r2.content == b""

    # Authority issues an UPDATE -> new ETag, replacement content.
    up = client.post(
        "/api/console/chains/pb-flood-ludhiana/update",
        headers=CONSOLE,
        json={
            "headline": "Flood upgraded: evacuate Phillaur low-lying areas",
            "severity": "Extreme",
        },
    )
    assert up.status_code == 200
    assert up.json()["state"] == "UPDATED"
    r3 = client.get(f"/api/cards/{card_id}", headers={"If-None-Match": etag})
    assert r3.status_code == 200
    body = r3.json()
    assert body["verdict"] == "OFFICIAL_UPDATED"
    assert body["official"]["headline"].startswith("Flood upgraded")
    assert body["official"]["severity"] == "Extreme"
    assert [h["msg_type"] for h in body["official"]["history"]] == ["Alert", "Update"]

    # Authority CANCELS -> card stands down.
    cancel = client.post(
        "/api/console/chains/pb-flood-ludhiana/cancel",
        headers=CONSOLE,
        json={"note": "River receding."},
    )
    assert cancel.status_code == 200
    r4 = client.get(f"/api/cards/{card_id}", headers={"If-None-Match": r3.headers["etag"]})
    assert r4.status_code == 200
    assert r4.json()["verdict"] == "OFFICIAL_CANCELLED"
    assert r4.json()["risk"]["action"] == "STAND_DOWN"
    assert r4.json()["official"]["instruction"] == "River receding."
    assert r4.json()["call_112"] == "tel:112"

    # Cannot cancel or update twice.
    again = client.post("/api/console/chains/pb-flood-ludhiana/cancel", headers=CONSOLE, json={})
    assert again.status_code == 409
    up2 = client.post("/api/console/chains/pb-flood-ludhiana/update", headers=CONSOLE, json={})
    assert up2.status_code == 409


def test_reset_restores_demo(client, repo):
    client.post("/api/console/chains/pb-flood-ludhiana/cancel", headers=CONSOLE, json={})
    assert client.post("/api/console/reset", headers=CONSOLE).json() == {"chains": 6}
    states = {
        c["chain_id"]: c["state"] for c in client.get("/api/console/chains", headers=CONSOLE).json()
    }
    assert states["pb-flood-ludhiana"] == "ACTIVE"


def test_update_unknown_chain_404(client):
    r = client.post("/api/console/chains/nope/update", headers=CONSOLE, json={})
    assert r.status_code == 404


def test_update_expired_chain_reactivates(client):
    r = client.post(
        "/api/console/chains/dl-heatwave/update", headers=CONSOLE, json={"extend_hours": 6}
    )
    assert r.status_code == 200
    assert r.json()["state"] == "UPDATED"


def test_card_not_found_and_expired(client, repo):
    assert client.get("/api/cards/doesnotexist123").status_code == 404
    assert client.get("/api/cards/x").status_code == 404
    expired = _store_check_card(repo, expired=True)
    assert client.get(f"/api/cards/{expired}").status_code == 404


def test_card_without_match_and_fail_closed(client, repo):
    none_id = _store_check_card(repo, chain_id=None)
    body = client.get(f"/api/cards/{none_id}").json()
    assert body["verdict"] == "NO_OFFICIAL_MATCH"
    assert body["risk"]["action"] == "DO_NOT_FORWARD"
    fc = _store_check_card(repo, chain_id=None, fail_closed=True)
    body = client.get(f"/api/cards/{fc}").json()
    assert body["verdict"] == "CANNOT_CHECK"
    assert body["call_112"] == "tel:112"


def test_card_lookup_uses_hash_only(repo):
    card_id, id_hash = new_card_id()
    assert card_id not in id_hash
    assert len(id_hash) == 64


def test_related_hazard_never_stands_down(client, repo):
    """Rain near Nangal must not be told 'stand down' because a dam alert was cancelled."""
    related = _store_check_card(repo, "pb-bhakra-release", reasons=("hazard_related",))
    body = client.get(f"/api/cards/{related}").json()
    assert body["verdict"] == "NO_OFFICIAL_MATCH"
    assert body["risk"]["action"] == "DO_NOT_FORWARD"
    exact = _store_check_card(repo, "pb-bhakra-release", reasons=("hazard_match",))
    assert client.get(f"/api/cards/{exact}").json()["verdict"] == "OFFICIAL_CANCELLED"


def test_if_none_match_uses_weak_comparison(client, repo):
    """Behind Render's Cloudflare the ETag arrives as W/"...": it must still give 304."""
    from app.routers.cards import etag_matches

    assert etag_matches('W/"abc"', '"abc"')
    assert etag_matches('"x", W/"abc"', '"abc"')
    assert etag_matches("*", '"abc"')
    assert not etag_matches('"abd"', '"abc"')
    assert not etag_matches(None, '"abc"')
    assert not etag_matches("", '"abc"')

    card_id = client.post("/api/check", json={"sample_id": "check-flood"}).json()["card"]["id"]
    etag = client.get(f"/api/cards/{card_id}").headers["etag"]
    r = client.get(f"/api/cards/{card_id}", headers={"If-None-Match": f"W/{etag}"})
    assert r.status_code == 304
    assert r.content == b""
