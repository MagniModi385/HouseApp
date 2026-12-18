# Spikes (Phase 0)

Throwaway experiments that settle risky choices before product code is built
(plan §7 Phase 0). Real AI provider calls live only here and in `make smoke-ai`.

| Spike | Task | Status |
|---|---|---|
| `measure/` | P0.4 measurement methods A/B/C | **Done on synthetic data**; real-photo run blocked on P0.2 |
| `segment/` | P0.5 segmentation options | **Blocked** — needs OpenRouter/Fireworks API keys and P0.3 labelled photos |
| `render/` | P0.6 code render (replaces the image-edit spike) | **In progress**: needs no API key; uses dataset images |
| `vision/` | P0.7 vision-check model + schema | **Blocked** — needs API keys and P0.2 fixtures |

Rules:

- Never commit API keys; read them from environment variables.
- Never commit unsafe test images.
- Each spike has a README and runs with one command.
- Record licence and measured results in `docs/PROGRESS.md` and the matching ADR.
