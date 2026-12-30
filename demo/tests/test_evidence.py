"""Mở nguồn: đoạn trích phải nằm đúng trang trong file gốc, không thấy thì không được bịa vị trí."""

import pytest
from fastapi.testclient import TestClient

from app.server.main import app
from app.server.state import state
from engine.extract import locate


@pytest.fixture
def api():
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def test_every_sample_quote_is_highlighted_on_its_page(api):
    for r in state.requirements:
        found = api.get(f"/api/requirements/{r['id']}/passage").json()
        assert found["page"] == r["page"] and found["boxes"], r["id"]
        assert all(0 <= x and 0 <= y and w > 0 and h > 0 and x + w <= 1 and y + h <= 1 for x, y, w, h in found["boxes"])


def test_every_company_document_points_to_a_real_passage(api):
    for e in api.get("/api/company").json()["evidence"]:
        found = api.get(f"/api/evidence/{e['id']}/passage").json()
        assert found["page"] == e["page"] and found["boxes"] and found["text"], e["id"]


def test_missing_passage_is_reported_not_invented(api):
    pdf = state.files["S-iso27001"]["data"]
    assert locate.find(pdf, ["câu này không có trong tài liệu"]) == {"page": None, "total": 1, "text": None, "boxes": []}
    state.requirement("T2-R03")["quote"] = "câu này không có trong tài liệu"
    found = api.get("/api/requirements/T2-R03/passage").json()
    assert found["page"] == 14 and found["boxes"] == [] and found["text"] is None


def test_page_image(api):
    r = api.get("/api/files/S-iso27001/pages/1/image")
    assert r.headers["content-type"] == "image/png" and r.content[:4] == b"\x89PNG"
    assert api.get("/api/files/S-iso27001/pages/9/image").status_code == 404


def test_renewed_certificate_points_to_the_new_file(api):
    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})
    found = api.get("/api/evidence/E07/passage").json()
    assert found["name"] == "iso27001-moi_gia-lap.pdf" and "30/11/2027" in found["text"]
