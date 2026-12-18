"""The PDF report (plan Phase 9)."""

import io

import pytest
from pypdf import PdfReader

from app.models.estimate import Estimate
from app.models.job import Job
from app.models.render import Render
from app.models.report import Report
from app.worker import DEFAULT_HANDLERS, run_once

from .scene import PROJECTS, WALL, WALL_NET, WINDOW, ZONE  # noqa: F401


@pytest.fixture(autouse=True)
def _jobs_use_the_fake_storage(monkeypatch, storage):
    for module in ("guardrail_job", "render.job", "report.job", "cleanup"):
        monkeypatch.setattr(f"app.services.{module}.get_storage", lambda: storage)


def _work(session_factory):
    while run_once(session_factory, "test-worker", dict(DEFAULT_HANDLERS)) is not None:
        pass


def _paint(s, colour="#B65C3A"):
    return s.put(
        [
            {
                "region_id": s.region["wall"],
                "material_id": s.material["paint-exterior-premium"],
                "options": {"colour_hex": colour, "colour_name": "Terracotta"},
            },
            {
                "region_id": s.region["custom_zone"],
                "material_id": s.material["tile-elevation-ceramic"],
            },
        ]
    )


def _make(client, s, variant=None):
    return client.post(f"/api/v1/variants/{variant or s.variant}/report", headers=s.headers)


def _pdf(client, storage, report_id, headers) -> tuple[PdfReader, bytes]:
    link = client.get(f"/api/v1/reports/{report_id}/download", headers=headers).json()
    assert link["filename"].startswith("houseapp-report-") and link["filename"].endswith(".pdf")

    key = next(k for k in storage.objects if k.startswith("reports/") and str(report_id) in k)
    data = storage.get_bytes(key)
    return PdfReader(io.BytesIO(data)), data


def test_a_report_is_made_and_has_every_section(client, session_factory, storage, scene):
    _paint(scene)
    response = _make(client, scene)
    assert response.status_code == 202 and response.json()["status"] == "queued"
    report_id = response.json()["id"]
    assert (
        client.get(f"/api/v1/reports/{report_id}/download", headers=scene.headers).status_code
        == 409
    )

    _work(session_factory)
    listed = client.get(f"{PROJECTS}/{scene.project}/reports", headers=scene.headers).json()
    assert [r["status"] for r in listed] == ["succeeded"]
    assert listed[0]["variant_name"] == "Design 1" and listed[0]["size_bytes"] > 10_000

    reader, data = _pdf(client, storage, report_id, scene.headers)
    assert data.startswith(b"%PDF") and len(data) < 5_000_000
    text = "\n".join(page.extract_text() for page in reader.pages)
    for expected in (
        "Exterior renovation estimate",
        "House",  # the project name
        "Design 1",
        "advisory estimate, not a quotation",
        "1. Photos and the new design",
        "Your photo",
        "Preview",
        "2. Parts of the house and their materials",
        "Front: Wall 1",
        "Exterior emulsion, premium",
        "3. Measurements",
        "4. What to buy",
        "5. Cost",
        "Rates used",
        "6. Assumptions and limits",
        "sample values",
        "Contractor notes",
    ):
        assert expected.lower() in text.lower(), expected
    assert len(reader.pages) >= 7
    assert sum(len(page.images) for page in reader.pages) >= 3  # photo, preview, outlines


def test_the_report_carries_the_numbers_of_the_estimate(
    client, db_session, session_factory, storage, scene
):
    _paint(scene)
    report_id = _make(client, scene).json()["id"]
    _work(session_factory)
    estimate = db_session.query(Estimate).one()
    reader, _ = _pdf(client, storage, report_id, scene.headers)
    text = "\n".join(page.extract_text() for page in reader.pages)

    from app.services.cost import rupees

    assert rupees(estimate.totals["grand_total"]) in text
    assert rupees(estimate.totals["low"]) in text and rupees(estimate.totals["high"]) in text
    assert "₹" in text  # the font has the rupee sign
    report = db_session.query(Report).one()
    assert str(report.estimate_id) == str(estimate.id)
    assert len(report.render_ids) == 1


def test_a_stale_preview_and_estimate_are_refreshed_for_the_report(
    client, db_session, session_factory, scene
):
    _paint(scene)
    client.post(
        f"/api/v1/variants/{scene.variant}/renders", json={"light": "left"}, headers=scene.headers
    )
    _work(session_factory)
    _paint(scene, "#2F4A6B")  # the picture on file is now out of date
    _make(client, scene)
    _work(session_factory)
    renders = db_session.query(Render).order_by(Render.created_at).all()
    assert len(renders) == 2 and all(r.status == "succeeded" for r in renders)
    assert db_session.query(Estimate).count() == 1


def test_regenerating_makes_a_new_report_and_keeps_the_old_one(client, session_factory, scene):
    _paint(scene)
    first = _make(client, scene).json()["id"]
    _work(session_factory)
    _paint(scene, "#2F4A6B")
    second = _make(client, scene).json()["id"]
    _work(session_factory)
    assert first != second
    listed = client.get(f"{PROJECTS}/{scene.project}/reports", headers=scene.headers).json()
    assert [r["id"] for r in listed] == [second, first]  # newest first, both kept
    assert all(r["status"] == "succeeded" for r in listed)


def test_asking_again_while_one_is_being_made_does_not_start_another(client, db_session, scene):
    _paint(scene)
    one = _make(client, scene).json()["id"]
    two = _make(client, scene).json()["id"]
    assert one == two
    assert db_session.query(Job).filter(Job.type == "report").count() == 1


def test_a_design_with_nothing_chosen_still_gets_a_report(client, session_factory, storage, scene):
    report_id = _make(client, scene).json()["id"]
    _work(session_factory)
    reader, _ = _pdf(client, storage, report_id, scene.headers)
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert "No materials chosen yet" in text and "Contractor notes" in text


def test_a_failing_report_is_recorded(client, db_session, session_factory, monkeypatch, scene):
    _paint(scene)
    _make(client, scene)
    for job in db_session.query(Job).filter(Job.type == "report"):
        job.max_attempts = 1
    db_session.commit()

    def broken(*_a, **_k):
        raise RuntimeError("no storage")

    monkeypatch.setattr(
        "app.services.report.job.get_storage",
        lambda: type("S", (), {"get_bytes": broken, "put_bytes": broken})(),
    )
    monkeypatch.setattr("app.services.report.job.ensure_render", broken)
    _work(session_factory)
    (report,) = client.get(f"{PROJECTS}/{scene.project}/reports", headers=scene.headers).json()
    assert report["status"] == "failed" and report["error_code"] == "REPORT_FAILED"


def test_other_people_cannot_make_list_or_download_a_report(
    client, register, session_factory, scene
):
    _paint(scene)
    report_id = _make(client, scene).json()["id"]
    _work(session_factory)
    stranger = register()
    assert (
        client.post(
            f"/api/v1/variants/{scene.variant}/report", headers=stranger["headers"]
        ).status_code
        == 404
    )
    assert (
        client.get(f"{PROJECTS}/{scene.project}/reports", headers=stranger["headers"]).status_code
        == 404
    )
    assert (
        client.get(f"/api/v1/reports/{report_id}/download", headers=stranger["headers"]).status_code
        == 404
    )


def test_deleting_a_project_removes_its_photos_previews_and_reports(
    client, session_factory, storage, scene
):
    _paint(scene)
    _make(client, scene)
    _work(session_factory)
    stored = {k for k in storage.objects}
    assert any(k.startswith("reports/") for k in stored) and any(
        k.startswith("renders/") for k in stored
    )

    assert client.delete(f"{PROJECTS}/{scene.project}", headers=scene.headers).status_code == 204
    _work(session_factory)
    assert not [k for k in storage.objects if k.startswith(("reports/", "renders/"))]
    assert len(storage.objects) < len(stored)


def test_hostile_names_cannot_break_or_inject_into_the_pdf(client, session_factory, storage, scene):
    nasty = '<script>alert(1)</script></style><h1>BIG</h1> & "q" {{ 7*7 }}'
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={"version": scene.version(), "name": nasty},
        headers=scene.headers,
    )
    client.patch(
        f"/api/v1/variants/{scene.variant}",
        json={"name": "<b>Design</b> {% raw %}"},
        headers=scene.headers,
    )
    _paint(scene)
    report_id = _make(client, scene).json()["id"]
    _work(session_factory)
    reader, _ = _pdf(client, storage, report_id, scene.headers)
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert "<script>alert(1)</script>" in text  # shown as plain text, not run or hidden
    assert "{{ 7*7 }}" in text and "49" not in text.split("{{ 7*7 }}")[0][-20:]  # not evaluated
    assert "<b>Design</b>" in text
    link = client.get(f"/api/v1/reports/{report_id}/download", headers=scene.headers).json()
    assert link["filename"].startswith("houseapp-report-") and "<" not in link["filename"]


# ------------------------------------------------------------------ notes on your choices (P11.1)
def _all_text(reader) -> str:
    """The whole PDF as one line, so a sentence that wraps still matches."""
    return " ".join(" ".join(page.extract_text() for page in reader.pages).split())


def _climate(client, s, climate):
    response = client.patch(
        f"{PROJECTS}/{s.project}",
        json={"version": s.version(), "climate": climate},
        headers=s.headers,
    )
    assert response.status_code == 200, response.text


def _parapet(client, s):
    """Add a parapet to the scene's outlines and return its id."""
    box = [[100, 100], [1100, 100], [1100, 160], [100, 160]]
    saved = client.put(
        f"/api/v1/images/{s.image}/regions",
        json={
            "version": s.version(),
            "regions": [
                {"label": "wall", "points": WALL, "id": s.region["wall"]},
                {"label": "window", "points": WINDOW, "id": s.region["window"]},
                {"label": "custom_zone", "points": ZONE, "id": s.region["custom_zone"]},
                {"label": "parapet", "points": box},
            ],
        },
        headers=s.headers,
    ).json()["regions"]
    return next(r["id"] for r in saved if r["label"] == "parapet")


def _report_text(client, session_factory, storage, s) -> tuple[str, PdfReader]:
    report_id = _make(client, s).json()["id"]
    _work(session_factory)
    reader, _ = _pdf(client, storage, report_id, s.headers)
    return _all_text(reader), reader


def test_the_report_explains_each_choice_and_its_warnings(client, session_factory, storage, scene):
    _climate(client, scene, "hot_dry")
    _paint(scene, "#2F4A6B")  # a dark blue wall in a hot, dry place; glazed tiles on the zone
    text, _ = _report_text(client, session_factory, storage, scene)

    assert text.index("2. Parts of the house") < text.index("Notes on your choices")
    assert text.index("Notes on your choices") < text.index("3. Measurements")
    for expected in (
        "Climate: Hot and dry.",
        "general advice",
        "Front: Wall 1",
        "Exterior emulsion, premium weatherproof",
        "Terracotta",  # the colour name saved by _paint
        "Fine, with care",
        "Keep in mind:",
        "Dark colours soak up the sun's heat and fade faster.",
        "Why it suits this part",
        "Weatherproof paint made for outside walls.",
        "Front: Part of a wall 1",
        "Ceramic elevation tile",
        "Glazed tiles do not fade in the sun.",
        "What to watch",
    ):
        assert expected in text, expected
    # the window has no material in the catalogue: said once, for the part
    assert "no finish for windows yet" in text and "Front: Window 1." in text


def test_a_warning_shown_with_a_part_is_not_repeated_under_what_to_buy(
    client, session_factory, storage, scene
):
    parapet = _parapet(client, scene)
    scene.put(
        [
            {"region_id": parapet, "material_id": scene.material["stone-slate-natural"]},
            {
                "region_id": scene.region["custom_zone"],
                "material_id": scene.material["tile-elevation-ceramic"],
            },
        ]
    )
    text, _ = _report_text(client, session_factory, storage, scene)
    assert text.count("is heavy for a balcony or parapet") == 1
    assert "Check with a structural engineer." in text
    assert "Think about this:" in text and "Think twice" in text
    # the quantity warning itself is untouched
    codes = {w["code"] for w in scene.quantities()["warnings"]}
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" in codes


def test_the_materials_table_shows_suitability_and_weight_beside_durability(
    client, session_factory, storage, scene
):
    _paint(scene)
    text, _ = _report_text(client, session_factory, storage, scene)
    for expected in (
        "Lasts about",
        "Weight",
        "Looking after it",
        "Suits",
        "20 years",  # the tile's durability
        "kg/sq ft",  # imperial first: the weight of a square foot
        "(18 kg/m²)",
        "Easy to keep clean. Pick a rough-surface tile outdoors.",  # the catalogue's suitability
        "Good for rain, sun and dust.",
    ):
        assert expected in text, expected


def test_with_no_climate_and_no_material_the_report_still_suggests_materials(
    client, session_factory, storage, scene
):
    text, _ = _report_text(client, session_factory, storage, scene)
    assert "Notes on your choices" in text
    assert "Climate: Not chosen." in text and "Choose a climate in the project settings" in text
    assert "No material chosen yet." in text
    assert "Good fits for this part" in text
    assert "Weatherproof paint made for outside walls." in text  # a reason for the best fit
    assert "Think about this:" not in text


def test_guidance_text_from_the_rules_is_escaped_in_the_report(
    client, session_factory, storage, scene, monkeypatch
):
    from app.services import guidance

    rules = guidance.load_rules()
    odd = {
        **rules,
        "no_material_notes": {**rules["no_material_notes"], "window": "<b>Odd</b> & {{ 7*7 }}."},
    }
    monkeypatch.setattr(guidance, "load_rules", lambda: odd)
    text, _ = _report_text(client, session_factory, storage, scene)
    assert "<b>Odd</b> & {{ 7*7 }}." in text
