# Vision-check spike (P0.7)

**Status: Blocked — needs provider API keys and P0.2 fixtures.**

## Goal

Find a model that reliably returns the §6 Stage 2 schema from a house photo:

```json
{ "safe": true, "unsafe_reason": null,
  "is_exterior_photo": true, "is_real_photo": true,
  "building_type": "independent_house | bungalow | low_rise_apartment | row_house | high_rise | commercial | other | none",
  "storeys_visible": 2, "house_fully_in_frame": true, "multiple_buildings": false,
  "issues": ["heavy_occlusion", "night", "extreme_angle", "watermark"],
  "confidence": 0.0 }
```

Test positives and negatives:

- interior photo
- sketch / render / screenshot
- high-rise / commercial building
- car-only photo
- unsafe content (use provider moderation; never store unsafe test images in
  the repo)

Candidate free model from the plan: `nvidia/nemotron-3.5-super-vl:free` via
OpenRouter. Also evaluate prompt-injection text inside photos (plan §5.9).

Environment variables: `OPENROUTER_API_KEY`, `FIREWORKS_API_KEY`.

Output goes into `docs/decisions/ADR-003-vision-model.md` and `PROGRESS.md`.
