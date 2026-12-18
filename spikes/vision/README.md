# Vision-check spike (P0.7)

**Status: In progress.** The app side is built (Phase 3). A first local run with Qwen3-VL 4B instruct is in `docs/PROGRESS.md` (Measured results). Run your own: `make local-vision`, then `spikes/vision/trial.py` (see its header). Needs a handful of exterior photos and negatives
(datasets in `fixtures/README.md`), plus either a local model (no key) or a
provider key.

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

Test positives and negatives: interior photo; sketch / render / screenshot;
high-rise / commercial building; car-only photo; unsafe content (use provider
moderation; never store unsafe test images in the repo). Also test
prompt-injection text inside photos (plan §5.9).

## Candidates (details and data terms in ADR-003)

Local, private: Qwen3-VL 4B/8B, Gemma 3 4B and VisionPsy2-850M (Apache-2.0, 1.7 GB,
image before text, thinking off; see ADR-003) via Ollama, MLX-VLM, llama.cpp or vLLM (run
natively on the Mac, not in Docker). The app talks to all of them through
`AI_VISION_PROVIDER=openai_compat`. Hosted: DeepSeek V4.1 Flash, Crux Alpha (free only
until 2026-12-22, prompts may be used for training, test photos only), Gemini
free tier, Groq free preview, OpenRouter `:free` vision models, Mistral free
mode.

Environment variables (never commit values): `OPENROUTER_API_KEY`,
`DEEPSEEK_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`.

Output goes into `docs/decisions/ADR-003-vision-model.md` and `PROGRESS.md`.
