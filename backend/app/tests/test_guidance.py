"""Material guidance: the rules file and the pure ranking functions (plan P11.2). No database."""

import copy
import random
import re
from types import SimpleNamespace

import pytest

from app.services import catalogue
from app.services import guidance as g
from app.services.variant_quantities import HEAVY_LABELS

pytestmark = pytest.mark.nodb

WALL_LIKE = ["wall", "custom_zone", "parapet", "compound_wall", "pillar", "balcony", "roof_edge", "roof"]
REAL_CLIMATES = [c for c in g.CLIMATES if c != "none"]


# ------------------------------------------------------------------ helpers
def _seed():
    return [
        SimpleNamespace(**entry)
        for entry in catalogue.load_seed()["materials"]
        if entry["category"] != "accessory"
    ]


@pytest.fixture(scope="module")
def materials():
    return _seed()


@pytest.fixture(scope="module")
def by_slug(materials):
    return {m.slug: m for m in materials}


@pytest.fixture
def rules():
    return copy.deepcopy(g.load_rules())


def _codes(assessment):
    return {w.code for w in assessment.warnings}


def _assess(by_slug, slug, label, climate="none", storeys=1, colour=None):
    return g.assess(by_slug[slug], label, climate, g.Context(storeys=storeys, colour_hex=colour))


def _rule_matches(rule, material, label):
    when = rule["when"]
    if "labels" in when and label not in when["labels"]:
        return False
    mats = when.get("materials")
    if mats and not (
        material.slug in mats.get("slugs", []) or material.category in mats.get("categories", [])
    ):
        return False
    return True


# ------------------------------------------------------------------ the rules file
def test_the_rules_file_is_valid_and_names_only_real_things(materials):
    rules = g.load_rules()
    slugs = {m.slug for m in materials} | {e["slug"] for e in catalogue.load_seed()["materials"]}
    assert g.check_rules(rules, known_slugs=slugs) == []


def test_every_slug_category_and_part_a_rule_names_exists():
    rules = g.load_rules()
    seed = catalogue.load_seed()["materials"]
    slugs = {e["slug"] for e in seed}
    categories = {e["category"] for e in seed}
    used_slugs, used_categories, used_labels = set(), set(), set()
    every_rule = rules["suitability"] + rules["climate_rules"] + rules["warning_rules"]
    for rule in every_rule:
        when = rule["when"]
        used_slugs |= set(when.get("materials", {}).get("slugs", []))
        used_categories |= set(when.get("materials", {}).get("categories", []))
        used_labels |= set(when.get("labels", []))
    assert used_slugs <= slugs
    assert used_categories <= categories
    assert used_labels <= set(g.GUIDED_LABELS)
    # and the catalogue the user can pick from is fully covered by the rules
    assert {e["slug"] for e in seed if e["category"] != "accessory"} <= used_slugs


def test_every_climate_has_its_own_rules_and_the_file_has_the_required_warnings():
    rules = g.load_rules()
    assert set(rules["climates"]) == set(g.CLIMATES)
    for climate in REAL_CLIMATES:
        own = [r for r in rules["climate_rules"] if climate in r["when"]["climates"]]
        assert len(own) >= 10, climate
        assert any(r.get("pros") for r in own) and any(r.get("cons") for r in own), climate
        assert any(climate in r["when"].get("climates", []) for r in rules["warning_rules"]), (
            climate
        )
    assert not any("none" in r["when"].get("climates", []) for r in rules["climate_rules"])
    codes = {r["code"] for r in rules["warning_rules"]}
    assert codes >= {
        "HEAVY_MATERIAL_CHECK_STRUCTURE",
        "GLASS_RAILING_NEEDS_SAFETY_GLASS",
        "WPC_NEEDS_CARE_IN_WET_WEATHER",
        "MILD_STEEL_RUSTS_NEAR_SEA",
        "ACP_NEEDS_FIRE_RATED_CORE",
        "DARK_COLOUR_ABSORBS_HEAT",
        "LIGHT_COLOUR_SHOWS_STAINS",
        "TILES_ON_PARAPET_WATERPROOFING",
        "FROST_CRACKS_THIRSTY_TILES_AND_STONE",
    }
    assert {c for c in codes if c.startswith("ROUGH_SURFACE")}


def test_every_material_on_every_part_it_is_listed_for_has_a_general_reason(materials):
    """A part-specific rule (not just durability) must say something about each pairing."""
    rules = g.load_rules()
    for m in materials:
        for label in m.applicable_labels:
            matching = [
                r
                for r in rules["suitability"]
                if "labels" in r["when"] and _rule_matches(r, m, label)
            ]
            assert matching, (m.slug, label)


def test_messages_are_short_plain_sentences():
    rules = g.load_rules()
    sentences = []
    for rule in rules["suitability"] + rules["climate_rules"] + rules["warning_rules"]:
        sentences += rule.get("pros", []) + rule.get("cons", [])
    sentences += [r["message"] for r in rules["warning_rules"]]
    sentences += list(rules["no_material_notes"].values())
    for text in sentences:
        assert text.endswith("."), text
        assert len(text) <= g.MAX_TEXT, text
        assert not re.search(r"\b[A-Z]{3,}_[A-Z_]+\b", text), text  # no codes
        assert not re.search(r"\b(ACP|WPC)\b", text), text  # the names say it in words


def test_a_broken_rules_file_is_reported(rules):
    def problems(change):
        broken = copy.deepcopy(rules)
        change(broken)
        return g.check_rules(broken, known_slugs={"paint-exterior-premium"})

    first = lambda r: r["suitability"][3]  # noqa: E731  (a rule that names a slug and a part)
    assert problems(lambda r: first(r)["when"]["materials"].update(slugs=["no-such-material"]))
    assert problems(lambda r: first(r)["when"].update(labels=["roof"]))
    assert problems(lambda r: first(r)["when"]["materials"].update(categories=["wood"]))
    assert problems(lambda r: first(r)["when"].update(colour="red"))  # unknown condition
    assert problems(lambda r: first(r)["pros"].append("Uses {nothing}."))
    assert problems(lambda r: first(r)["pros"].append("x" * 400))
    assert problems(lambda r: first(r)["pros"].append(""))
    assert problems(lambda r: r["suitability"][0].update(id=r["suitability"][1]["id"]))
    assert problems(lambda r: r["suitability"][0]["when"].update(climates=["coastal"]))
    assert problems(lambda r: r["climate_rules"][0]["when"].pop("climates"))
    assert problems(lambda r: r["climate_rules"][0]["when"].update(climates=["none"]))
    assert problems(lambda r: r["warning_rules"][0].update(severity="loud"))
    assert problems(lambda r: r["warning_rules"][0].update(code="not a code"))
    assert problems(lambda r: r["warning_rules"][1].update(code=r["warning_rules"][0]["code"]))
    assert problems(lambda r: r["suitability"].append({"id": "empty", "when": {}}))
    assert problems(lambda r: r["scoring"].update(ok_min=90))
    assert problems(lambda r: r["climates"].pop("cold"))
    assert problems(lambda r: r.pop("warning_rules"))
    assert problems(lambda r: r["warning_rules"][0]["when"].update(heavy=False))
    assert problems(
        lambda r: r["suitability"][0]["when"].update(lightness_min=10, lightness_max=20)
    )
    assert g.check_rules(rules, known_slugs=None) == []


def test_a_rules_file_with_a_mistake_refuses_to_load(tmp_path, monkeypatch, rules):
    rules["warning_rules"][0]["severity"] = "loud"
    bad = tmp_path / "rules.json"
    import json

    bad.write_text(json.dumps(rules), encoding="utf-8")
    monkeypatch.setattr(g, "RULES_FILE", bad)
    g.load_rules.cache_clear()
    try:
        with pytest.raises(g.GuidanceRulesError):
            g.load_rules()
    finally:
        monkeypatch.undo()
        g.load_rules.cache_clear()
    assert g.load_rules()["scoring"]["base"] == 50


# ------------------------------------------------------------------ colour
def test_lightness_runs_from_black_to_white():
    assert g.lightness("#000000") == pytest.approx(0, abs=0.01)
    assert g.lightness("#FFFFFF") == pytest.approx(100, abs=0.01)
    assert g.lightness("#777777") == pytest.approx(50, abs=0.6)  # mid grey


def test_the_catalogue_shades_fall_on_the_expected_side_of_dark_and_light():
    dark = [h for h in ("#4A4D52", "#2F4A6B") if g.lightness(h) <= 45]
    assert dark == ["#4A4D52", "#2F4A6B"]  # charcoal, deep blue
    assert g.lightness("#B65C3A") > 45  # terracotta is mid
    assert g.lightness("#F2EEE3") >= 82 and g.lightness("#EBD9B4") >= 82  # off white, cream
    assert g.lightness("#D8C3A0") < 82 and g.lightness("#9CAF88") < 82


# ------------------------------------------------------------------ ranking
def test_ranking_is_best_first_and_stable(materials):
    first = g.rank_materials(materials, "wall", "coastal", g.Context(storeys=2))
    second = g.rank_materials(materials, "wall", "coastal", g.Context(storeys=2))
    assert [a.as_dict() for a in first] == [a.as_dict() for a in second]
    assert [a.score for a in first] == sorted((a.score for a in first), reverse=True)
    shuffled = list(materials)
    random.Random(7).shuffle(shuffled)
    assert [
        a.slug for a in g.rank_materials(shuffled, "wall", "coastal", g.Context(storeys=2))
    ] == [a.slug for a in first]


def test_equal_scores_are_ordered_by_name():
    def fake(slug, name):
        return SimpleNamespace(
            slug=slug,
            name=name,
            category="paint",
            applicable_labels=["wall"],
            active=True,
            durability_years=8,
            weight_kg_m2=0.3,
            swatch_hex=None,
            suitability=None,
        )

    ranked = g.rank_materials([fake("b", "Zinc paint"), fake("a", "Alpha paint")], "wall", "none")
    assert ranked[0].score == ranked[1].score
    assert [a.name for a in ranked] == ["Alpha paint", "Zinc paint"]


def test_only_materials_listed_for_the_part_and_switched_on_are_ranked(materials, by_slug):
    ranked = g.rank_materials(materials, "railing", "none")
    assert {a.category for a in ranked} == {"glass_railing", "metal_railing", "paint"}
    assert all("railing" in by_slug[a.slug].applicable_labels for a in ranked)
    off = SimpleNamespace(**{**vars(by_slug["metal-railing-ss304"]), "active": False})
    others = [m for m in materials if m.slug != "metal-railing-ss304"]
    assert "metal-railing-ss304" not in {
        a.slug for a in g.rank_materials(others + [off], "railing", "none")
    }


def test_the_verdict_always_agrees_with_the_score_and_the_warnings(materials):
    scoring = g.load_rules()["scoring"]
    for climate in g.CLIMATES:
        for label in g.GUIDED_LABELS:
            for storeys in (1, 3):
                for a in g.rank_materials(materials, label, climate, g.Context(storeys=storeys)):
                    assert scoring["min"] <= a.score <= scoring["max"]
                    expected = (
                        "good"
                        if a.score >= scoring["good_min"]
                        else "ok"
                        if a.score >= scoring["ok_min"]
                        else "caution"
                    )
                    assert a.verdict == expected, (climate, label, a.slug)
                    assert a.verdict_label == scoring["verdict_labels"][a.verdict]
                    severities = {w.severity for w in a.warnings}
                    if "caution" in severities:
                        assert a.verdict == "caution"
                    elif severities:
                        assert a.verdict != "good"


def test_every_part_gets_at_least_one_recommendation_with_reasons(materials):
    """The phase's acceptance rule. A window is the one part the catalogue has nothing for."""
    for climate in g.CLIMATES:
        for label in g.GUIDED_LABELS:
            ranked = g.rank_materials(materials, label, climate, g.Context(storeys=3))
            picked = g.recommend(ranked)
            if label == "window":
                assert not ranked
                assert "window" in g.no_material_note(label).lower()
                continue
            assert 1 <= len(picked) <= g.RECOMMENDATIONS_PER_PART, (climate, label)
            for a in picked:
                assert a.pros or a.cons, (climate, label, a.slug)
                assert all(isinstance(t, str) and t for t in a.pros + a.cons)
    assert g.no_material_note("pillar") == g.load_rules()["no_material_notes"]["default"]


def test_a_recommendation_skips_think_twice_materials_unless_nothing_else_is_left(materials):
    ranked = g.rank_materials(materials, "parapet", "none")
    assert any(a.verdict == "caution" for a in ranked)  # heavy slate
    assert all(a.verdict != "caution" for a in g.recommend(ranked))
    only_bad = [a for a in ranked if a.verdict == "caution"]
    assert g.recommend(only_bad) == only_bad[:1]


def test_reasons_are_unique_capped_and_filled_in(materials):
    cap = g.load_rules()["scoring"]["max_reasons"]
    for climate in g.CLIMATES:
        for label in g.GUIDED_LABELS:
            for a in g.rank_materials(materials, label, climate, g.Context(storeys=3)):
                for texts in (a.pros, a.cons):
                    assert len(texts) <= cap and len(set(texts)) == len(texts)
                    assert not any("{" in t or "}" in t for t in texts)
                for w in a.warnings:
                    assert "{" not in w.message and w.message.endswith(".")


def test_a_material_with_no_rule_still_gets_a_reason():
    odd = SimpleNamespace(
        slug="mystery-board",
        name="Mystery board",
        category="panels",
        applicable_labels=["gate"],
        active=True,
        durability_years=None,
        weight_kg_m2=None,
        swatch_hex=None,
        suitability="Made up for this test.",
    )
    (result,) = g.rank_materials([odd], "gate", "none")
    assert result.pros == ["Made up for this test."] and result.material_id is None
    odd.suitability = None
    assert g.rank_materials([odd], "gate", "none")[0].pros == [
        "Listed in the catalogue for this part."
    ]


def test_the_context_may_be_a_plain_dict(materials):
    as_dict = g.rank_materials(materials, "wall", "hot_dry", {"storeys": 3})
    as_object = g.rank_materials(materials, "wall", "hot_dry", g.Context(storeys=3))
    assert [a.as_dict() for a in as_dict] == [a.as_dict() for a in as_object]
    assert g.rank_materials(materials, "wall", "hot_dry", None)


def test_an_unknown_climate_is_treated_as_not_chosen(materials):
    a = g.rank_materials(materials, "wall", "tropical")
    b = g.rank_materials(materials, "wall", "none")
    assert [x.as_dict() for x in a] == [x.as_dict() for x in b]
    assert g.valid_climate(None) == "none" and g.valid_climate("cold") == "cold"


# ------------------------------------------------------------------ climate effects
def _order(materials, label, climate, **ctx):
    return [a.slug for a in g.rank_materials(materials, label, climate, g.Context(**ctx))]


def test_near_the_sea_stainless_steel_beats_mild_steel(materials):
    order = _order(materials, "railing", "coastal")
    assert order.index("metal-railing-ss304") < order.index("metal-railing-ms")
    assert order[0] == "metal-railing-ss304"
    ms = g.rank_materials(materials, "railing", "coastal")[order.index("metal-railing-ms")]
    assert ms.verdict == "caution" and "MILD_STEEL_RUSTS_NEAR_SEA" in _codes(ms)
    assert any("rust" in c.lower() for c in ms.cons)
    # elsewhere mild steel is simply the cheap option
    inland = {a.slug: a for a in g.rank_materials(materials, "railing", "none")}
    assert inland["metal-railing-ms"].verdict == "ok"
    assert "MILD_STEEL_RUSTS_NEAR_SEA" not in _codes(inland["metal-railing-ms"])


def test_the_climate_changes_the_ranking_the_way_a_homeowner_would_expect(materials):
    # heavy rain: premium paint over economy, glazed tiles over clay
    rain = _order(materials, "wall", "heavy_rain")
    assert rain.index("paint-exterior-premium") < rain.index("paint-exterior-economy")
    assert rain.index("tile-elevation-ceramic") < rain.index("tile-brick-look")
    assert rain.index("texture-sand-finish") < rain.index("texture-rough-cast")
    # cold: low-absorption glazed tile and slate over clay tile
    cold = _order(materials, "wall", "cold")
    assert cold.index("tile-elevation-ceramic") < cold.index("tile-brick-look")
    assert cold.index("stone-slate-natural") < cold.index("stone-veneer-thin")
    # hot and dry: wood-look boards do badly in full sun
    hot = {a.slug: a for a in g.rank_materials(materials, "wall", "hot_dry")}
    none = {a.slug: a for a in g.rank_materials(materials, "wall", "none")}
    assert hot["panel-wpc-cladding"].score < none["panel-wpc-cladding"].score
    # the same list differs between climates
    assert len({tuple(_order(materials, "wall", c)) for c in g.CLIMATES}) >= 4


def test_climate_reasons_lead_the_lists(materials):
    coastal = {a.slug: a for a in g.rank_materials(materials, "railing", "coastal")}
    assert "salty air" in coastal["metal-railing-ss304"].pros[0].lower()


# ------------------------------------------------------------------ warning rules
def test_heavy_cladding_on_a_balcony_or_parapet_needs_an_engineer(by_slug):
    slate = by_slug["stone-slate-natural"]
    assert slate.weight_kg_m2 > catalogue.heavy_threshold_kg_m2()
    for label in ("balcony", "parapet"):
        a = g.assess(slate, label, "none")
        assert "HEAVY_MATERIAL_CHECK_STRUCTURE" in _codes(a) and a.verdict == "caution"
        message = next(w.message for w in a.warnings if w.code == "HEAVY_MATERIAL_CHECK_STRUCTURE")
        assert "structural engineer" in message and "Natural slate cladding" in message
    on_wall = g.assess(slate, "wall", "none")
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" not in _codes(on_wall)
    assert "HEAVY_MATERIAL_CHECK_WALL" in _codes(on_wall) and on_wall.verdict != "caution"
    # a light material is fine on a parapet
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" not in _codes(
        g.assess(by_slug["paint-exterior-premium"], "parapet", "none")
    )


def test_the_heavy_rule_uses_the_same_threshold_and_parts_as_the_quantity_warning(materials):
    threshold = catalogue.heavy_threshold_kg_m2()
    assert set(HEAVY_LABELS) == {"balcony", "parapet"}
    for m in materials:
        for label in HEAVY_LABELS:
            flagged = "HEAVY_MATERIAL_CHECK_STRUCTURE" in _codes(g.assess(m, label, "none"))
            assert flagged == bool(m.weight_kg_m2 and m.weight_kg_m2 > threshold), (m.slug, label)
        tiles_warned = "TILES_ON_PARAPET_WATERPROOFING" in _codes(g.assess(m, "parapet", "none"))
        assert tiles_warned == (m.category == "tiles")
    # the line itself: strictly above the threshold, and the context can move it
    boundary = SimpleNamespace(
        slug="x", name="X", category="panels", applicable_labels=["parapet"],
        weight_kg_m2=threshold, durability_years=10, active=True,
    )  # fmt: skip
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" not in _codes(g.assess(boundary, "parapet", "none"))
    boundary.weight_kg_m2 = threshold + 0.1
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" in _codes(g.assess(boundary, "parapet", "none"))
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" not in _codes(
        g.assess(boundary, "parapet", "none", g.Context(heavy_kg_m2=threshold + 5))
    )


def test_glass_railings_need_toughened_laminated_glass_and_a_strong_fixing(by_slug):
    for slug in ("glass-railing-framed", "glass-railing-spigot"):
        a = _assess(by_slug, slug, "railing")
        (w,) = [w for w in a.warnings if w.code == "GLASS_RAILING_NEEDS_SAFETY_GLASS"]
        assert "toughened laminated" in w.message and "fix" in w.message.lower()
        assert w.severity == "note" and a.verdict != "good"
    assert "GLASS_SPIGOT_NEEDS_STRONG_EDGE" in _codes(
        _assess(by_slug, "glass-railing-spigot", "railing")
    )
    assert "GLASS_SPIGOT_NEEDS_STRONG_EDGE" not in _codes(
        _assess(by_slug, "glass-railing-framed", "railing")
    )
    assert "GLASS_FIXINGS_NEAR_SEA" in _codes(
        _assess(by_slug, "glass-railing-framed", "railing", "coastal")
    )
    assert not _codes(_assess(by_slug, "metal-railing-ss304", "railing")) & {
        "GLASS_RAILING_NEEDS_SAFETY_GLASS"
    }


def test_wood_look_panels_need_care_in_heavy_rain_and_near_the_sea_only(by_slug):
    for climate, expected in (
        ("coastal", True), ("heavy_rain", True), ("hot_dry", False), ("cold", False), ("none", False)
    ):  # fmt: skip
        a = _assess(by_slug, "panel-wpc-cladding", "wall", climate)
        assert ("WPC_NEEDS_CARE_IN_WET_WEATHER" in _codes(a)) is expected, climate
    assert "WPC_NEEDS_CARE_IN_WET_WEATHER" not in _codes(
        _assess(by_slug, "panel-acp-sheet", "wall", "coastal")
    )


def test_aluminium_composite_panels_on_three_or_more_floors_need_a_fire_rated_core(by_slug):
    for storeys, expected in ((1, False), (2, False), (3, True), (4, True)):
        a = _assess(by_slug, "panel-acp-sheet", "wall", storeys=storeys)
        assert ("ACP_NEEDS_FIRE_RATED_CORE" in _codes(a)) is expected, storeys
        if expected:
            assert a.verdict == "caution"
            assert "fire-rated core" in a.warnings[0].message
    assert "ACP_NEEDS_FIRE_RATED_CORE" not in _codes(
        _assess(by_slug, "panel-wpc-cladding", "wall", storeys=4)
    )


def test_a_dark_colour_is_flagged_in_a_hot_dry_climate_by_its_hex(by_slug):
    for hex_colour in ("#2F4A6B", "#4A4D52", "#000000"):
        a = _assess(by_slug, "paint-exterior-premium", "wall", "hot_dry", colour=hex_colour)
        assert "DARK_COLOUR_ABSORBS_HEAT" in _codes(a), hex_colour
        assert a.verdict != "good"
    for hex_colour in ("#B65C3A", "#F2EEE3", "#D8C3A0"):
        a = _assess(by_slug, "paint-exterior-premium", "wall", "hot_dry", colour=hex_colour)
        assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(a), hex_colour
    dark = "#2F4A6B"
    for climate in ("none", "coastal", "heavy_rain", "cold"):
        assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(
            _assess(by_slug, "paint-exterior-premium", "wall", climate, colour=dark)
        )
    # without a colour there is nothing to judge
    assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(
        _assess(by_slug, "paint-exterior-premium", "wall", "hot_dry")
    )
    # light shades are praised instead
    light = _assess(by_slug, "paint-exterior-premium", "wall", "hot_dry", colour="#F2EEE3")
    assert any("reflects the sun" in p for p in light.pros)
    # a texture counts as paint here; a metal gate or a railing does not
    assert "DARK_COLOUR_ABSORBS_HEAT" in _codes(
        _assess(by_slug, "texture-sand-finish", "wall", "hot_dry", colour=dark)
    )
    assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(
        _assess(by_slug, "paint-enamel-metal", "gate", "hot_dry", colour="#4A4D52")
    )


def test_check_choice_reads_the_chosen_colour_or_falls_back_to_the_swatch(by_slug):
    paint = by_slug["paint-exterior-premium"]
    chosen = g.check_choice(paint, {"colour_hex": "#2F4A6B"}, "wall", "hot_dry", 2)
    assert "DARK_COLOUR_ABSORBS_HEAT" in _codes(chosen)
    assert chosen.verdict != "good" and chosen.slug == "paint-exterior-premium"
    default = g.check_choice(paint, {}, "wall", "hot_dry", 2)  # the swatch is a light cream
    assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(default)
    charcoal = SimpleNamespace(**{**vars(paint), "swatch_hex": "#4A4D52"})
    assert "DARK_COLOUR_ABSORBS_HEAT" in _codes(
        g.check_choice(charcoal, None, "wall", "hot_dry", 1)
    )
    # the options' colour wins over the swatch
    assert "DARK_COLOUR_ABSORBS_HEAT" not in _codes(
        g.check_choice(charcoal, {"colour_hex": "#EBD9B4"}, "wall", "hot_dry", 1)
    )
    # a bad colour is ignored, not an error
    assert g.check_choice(paint, {"colour_hex": "blue"}, "wall", "hot_dry", 1).verdict


def test_very_light_colours_show_stains_in_heavy_rain(by_slug):
    for hex_colour in ("#F2EEE3", "#EBD9B4", "#FFFFFF"):
        a = _assess(by_slug, "paint-exterior-premium", "wall", "heavy_rain", colour=hex_colour)
        assert "LIGHT_COLOUR_SHOWS_STAINS" in _codes(a), hex_colour
    for hex_colour in ("#B65C3A", "#9CAF88", "#2F4A6B", "#D8C3A0"):
        a = _assess(by_slug, "paint-exterior-premium", "wall", "heavy_rain", colour=hex_colour)
        assert "LIGHT_COLOUR_SHOWS_STAINS" not in _codes(a), hex_colour
    assert "LIGHT_COLOUR_SHOWS_STAINS" not in _codes(
        _assess(by_slug, "paint-exterior-premium", "wall", "hot_dry", colour="#F2EEE3")
    )


def test_rough_surfaces_collect_dirt_in_heavy_rain_and_dust_in_dry_heat(by_slug):
    rough = ("texture-rough-cast", "stone-slate-natural", "stone-veneer-thin")
    for slug in rough:
        assert "ROUGH_SURFACE_HOLDS_DIRT_IN_RAIN" in _codes(
            _assess(by_slug, slug, "wall", "heavy_rain")
        )
        assert "ROUGH_SURFACE_HOLDS_DUST" in _codes(_assess(by_slug, slug, "wall", "hot_dry"))
        for climate in ("none", "coastal", "cold"):
            assert not _codes(_assess(by_slug, slug, "wall", climate)) & {
                "ROUGH_SURFACE_HOLDS_DIRT_IN_RAIN",
                "ROUGH_SURFACE_HOLDS_DUST",
            }
    for smooth in ("texture-sand-finish", "paint-exterior-premium", "tile-elevation-ceramic"):
        assert not _codes(_assess(by_slug, smooth, "wall", "heavy_rain")) & {
            "ROUGH_SURFACE_HOLDS_DIRT_IN_RAIN"
        }


def test_tiles_on_a_parapet_top_need_waterproofing(by_slug):
    for slug in ("tile-elevation-ceramic", "tile-brick-look"):
        assert "TILES_ON_PARAPET_WATERPROOFING" in _codes(_assess(by_slug, slug, "parapet"))
        assert "TILES_ON_PARAPET_WATERPROOFING" not in _codes(_assess(by_slug, slug, "wall"))
    text = next(
        w.message
        for w in _assess(by_slug, "tile-elevation-ceramic", "parapet").warnings
        if w.code == "TILES_ON_PARAPET_WATERPROOFING"
    )
    assert text.startswith("Ceramic elevation tile on a parapet needs waterproofing")


def test_cold_climates_want_low_absorption_tiles_and_stone(by_slug):
    for slug in (
        "tile-elevation-ceramic",
        "tile-brick-look",
        "stone-slate-natural",
        "stone-veneer-thin",
    ):
        assert "FROST_CRACKS_THIRSTY_TILES_AND_STONE" in _codes(
            _assess(by_slug, slug, "wall", "cold")
        )
        assert "FROST_CRACKS_THIRSTY_TILES_AND_STONE" not in _codes(
            _assess(by_slug, slug, "wall", "hot_dry")
        )
    assert "FROST_CRACKS_THIRSTY_TILES_AND_STONE" not in _codes(
        _assess(by_slug, "paint-exterior-premium", "wall", "cold")
    )
    clay = _assess(by_slug, "tile-brick-look", "wall", "cold")
    glazed = _assess(by_slug, "tile-elevation-ceramic", "wall", "cold")
    assert glazed.score > clay.score
    assert any("frost" in c.lower() for c in clay.cons)


def test_a_chosen_material_is_judged_for_its_part_and_climate(by_slug):
    ok = g.check_choice(by_slug["metal-railing-ss304"], {}, "railing", "coastal", 2)
    assert ok.verdict == "good" and not ok.warnings
    bad = g.check_choice(by_slug["metal-railing-ms"], {}, "railing", "coastal", 2)
    assert bad.verdict == "caution" and bad.warnings[0].severity == "caution"
    assert bad.warnings[0].message.startswith("Mild steel rusts near the sea")
    as_dict = bad.as_dict()
    assert as_dict["warnings"][0]["code"] == "MILD_STEEL_RUSTS_NEAR_SEA"
    assert set(as_dict) >= {"slug", "name", "score", "verdict", "verdict_label", "pros", "cons"}


def test_warnings_list_cautions_first_then_by_code(by_slug):
    a = _assess(by_slug, "stone-slate-natural", "parapet", "heavy_rain")
    assert [w.severity for w in a.warnings][0] == "caution"
    keys = [(w.severity != "caution", w.code) for w in a.warnings]
    assert keys == sorted(keys)
