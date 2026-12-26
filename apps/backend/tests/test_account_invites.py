"""US-143.1: single-use invite codes for new students and educators."""

import asyncio
import uuid

import pytest
import pytest_asyncio
from asterism.core import config
from asterism.core.invites import CODE_ALPHABET, INVITE_LIFETIME_SECONDS
from asterism.domains.account_invites.models import AccountInviteModel
from asterism.domains.account_invites.service import INVALID_CODE, hash_code
from asterism.domains.user.models import DeletedUserModel, UserModel
from sqlalchemy import delete, select, update
from test_classes import ROLES
from test_classes import api as _api
from test_projects_api import auth
from test_projects_api import project_api as _project_api

pytestmark = pytest.mark.asyncio
project_api = _project_api
api = _api
KEY = "test-system-key"
URL = "/account-invites"


@pytest_asyncio.fixture(autouse=True)
async def admin_and_key(api, monkeypatch):
    monkeypatch.setattr(config, "system_key", KEY)
    _, sessions = api
    async with sessions() as session:
        await session.execute(update(UserModel).where(UserModel.id == "admin").values(group_id="admin"))
        await session.commit()


async def make(client, group="student", label="Priya"):
    response = await client.post(URL, headers=auth("admin"), json={"label": label, "group": group})
    assert response.status_code == 201, response.text
    return response.json()


async def check(client, code, key=KEY):
    return await client.post(f"{URL}/check", json={"code": code, "system_key": key})


async def redeem(client, code, user_id="new-1", key=KEY):
    return await client.post(
        f"{URL}/redeem",
        json={
            "code": code,
            "user_id": user_id,
            "display_name": "Priya P",
            "email": f"{user_id}@example.test",
            "system_key": key,
        },
    )


async def listed(client):
    response = await client.get(URL, headers=auth("admin"))
    assert response.status_code == 200
    return response.json()["items"]


async def assert_refused(client, code):
    for response in (await check(client, code), await redeem(client, code, user_id="refused")):
        assert response.status_code == 400 and response.json()["detail"] == INVALID_CODE


@pytest.mark.parametrize("group", ["student", "educator"])
async def test_a_code_creates_one_account_in_its_group(api, group):
    client, sessions = api
    invite = await make(client, group)
    parts = invite["code"].split("-")
    assert [len(part) for part in parts] == [4, 4, 4, 4] and set("".join(parts)) <= set(CODE_ALPHABET)
    assert (await check(client, invite["code"])).status_code == 204
    assert (await redeem(client, invite["code"])).status_code == 204
    async with sessions() as session:
        user = await session.get(UserModel, "new-1")
        assert (user.name, user.email, user.group_id) == ("Priya P", "new-1@example.test", group)
        stored = await session.scalar(select(AccountInviteModel))
        assert stored.code_hash == hash_code(invite["code"]) and stored.redeemed_by == "new-1"

    await assert_refused(client, invite["code"])
    [row] = await listed(client)
    assert (row["status"], row["group"], row["redeemed_name"]) == ("used", group, "Priya P")
    assert "code" not in row and "code_hash" not in row


async def test_an_invited_educator_can_create_a_class_and_a_student_cannot(api, monkeypatch):
    client, _ = api
    for group, expected in (("educator", 201), ("student", 403)):
        monkeypatch.setitem(ROLES, f"new-{group}", "user")
        invite = await make(client, group)
        assert (await redeem(client, invite["code"], user_id=f"new-{group}")).status_code == 204
        response = await client.post("/classes", headers=auth(f"new-{group}"), json={"name": "Biology"})
        assert response.status_code == expected


async def test_case_spaces_and_hyphens_do_not_matter(api):
    client, _ = api
    code = (await make(client))["code"]
    assert (await check(client, code.replace("-", " ").lower())).status_code == 204
    assert (await redeem(client, code.replace("-", "").lower())).status_code == 204


async def test_concurrent_sign_ups_admit_exactly_one_account(api):
    client, sessions = api
    invite = await make(client)
    results = await asyncio.gather(*(redeem(client, invite["code"], user_id=f"race-{n}") for n in range(4)))
    assert sorted(response.status_code for response in results) == [204, 400, 400, 400]
    async with sessions() as session:
        assert len((await session.scalars(select(UserModel.id).where(UserModel.id.like("race-%")))).all()) == 1


async def test_a_failed_redemption_leaves_the_code_unused(api):
    client, sessions = api
    invite = await make(client)
    async with sessions() as session:
        session.add(DeletedUserModel(id="gone"))
        await session.commit()
    # A deleted id, and an account that already exists.
    for user_id in ("gone", "s1"):
        assert (await redeem(client, invite["code"], user_id=user_id)).status_code == 400
    assert [row["status"] for row in await listed(client)] == ["unused"]
    assert (await redeem(client, invite["code"])).status_code == 204


async def test_unknown_expired_and_withdrawn_codes_are_refused_alike(api):
    client, sessions = api
    expired, withdrawn = await make(client, label="A"), await make(client, label="B")
    async with sessions() as session:
        await session.execute(
            update(AccountInviteModel)
            .where(AccountInviteModel.id == uuid.UUID(expired["id"]))
            .values(expires_at=AccountInviteModel.expires_at - INVITE_LIFETIME_SECONDS - 1)
        )
        await session.commit()
    for _ in range(2):  # withdrawing again changes nothing
        assert (await client.delete(f"{URL}/{withdrawn['id']}", headers=auth("admin"))).status_code == 204
    for code in (expired["code"], withdrawn["code"], "2222-2222-2222-2222"):
        await assert_refused(client, code)
    assert {row["label"]: row["status"] for row in await listed(client)} == {"A": "expired", "B": "revoked"}


@pytest.mark.parametrize(
    "change",
    [
        update(UserModel).where(UserModel.id == "boss").values(suspended_at=1),
        update(UserModel).where(UserModel.id == "boss").values(group_id="student"),
        delete(UserModel).where(UserModel.id == "boss"),
    ],
    ids=["suspended", "demoted", "deleted"],
)
async def test_codes_stop_working_when_their_admin_is_no_longer_active(api, change):
    client, sessions = api
    invite = await make(client)
    async with sessions() as session:
        session.add(UserModel(id="boss", group_id="admin"))
        await session.flush()
        await session.execute(update(AccountInviteModel).values(created_by="boss"))
        await session.commit()
    assert (await check(client, invite["code"])).status_code == 204
    async with sessions() as session:
        await session.execute(change)
        await session.commit()
    await assert_refused(client, invite["code"])
    assert [row["status"] for row in await listed(client)] == ["inactive"]


async def test_a_used_code_stays_used_after_its_account_is_deleted(api):
    client, sessions = api
    invite = await make(client)
    await redeem(client, invite["code"])
    async with sessions() as session:
        await session.execute(delete(UserModel).where(UserModel.id == "new-1"))
        await session.commit()
    await assert_refused(client, invite["code"])
    [row] = await listed(client)
    assert (row["status"], row["redeemed_name"]) == ("used", "Priya P")


async def test_used_and_unknown_invites_cannot_be_withdrawn(api):
    client, _ = api
    invite = await make(client)
    await redeem(client, invite["code"])
    assert (await client.delete(f"{URL}/{invite['id']}", headers=auth("admin"))).status_code == 400
    assert (await client.delete(f"{URL}/{uuid.uuid4()}", headers=auth("admin"))).status_code == 404


async def test_only_admins_manage_invites(api):
    client, _ = api
    invite = await make(client)
    for user in ("s1", "teach"):
        headers = auth(user)
        assert (await client.get(URL, headers=headers)).status_code == 403
        created = await client.post(URL, headers=headers, json={"label": "x", "group": "educator"})
        assert created.status_code == 403
        assert (await client.delete(f"{URL}/{invite['id']}", headers=headers)).status_code == 403


async def test_server_routes_require_the_system_key(api):
    client, _ = api
    invite = await make(client)
    for key in ("wrong", ""):
        assert (await check(client, invite["code"], key=key)).status_code == 401
        assert (await redeem(client, invite["code"], key=key)).status_code == 401


async def test_only_student_and_educator_can_be_invited(api):
    client, _ = api
    for body in (
        {"label": "x", "group": "admin"},
        {"label": "x", "group": "night"},
        {"label": "x"},
        {"label": " ", "group": "student"},
        {"label": "x" * 81, "group": "student"},
    ):
        assert (await client.post(URL, headers=auth("admin"), json=body)).status_code == 422


async def test_logs_never_hold_the_code(api, caplog):
    client, _ = api
    invite = await make(client)
    await redeem(client, invite["code"])
    assert invite["code"] not in caplog.text and invite["code"].replace("-", "") not in caplog.text
