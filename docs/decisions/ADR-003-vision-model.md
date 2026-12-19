# ADR-003: Vision check model and data terms
Date: 2026-12-18 · Status: **Accepted for now (development and demo)** on 2026-12-18. Revisit before any real customer photo

## Context

Stage 2 of the guardrails (§6) makes one vision call per image and must return
a fixed JSON schema reliably, including refusals for unsafe content and a
building-type classification. Provider data terms matter: free tiers often
keep prompts and may train on them, which is acceptable for test photos only.

Candidates to measure in `spikes/vision/` (verified from provider pages on
2026-12-18 unless marked):

| Candidate | Cost | Limits | Licence / data terms |
|---|---|---|---|
| DeepSeek V4.1 Flash (`deepseek-flash`; OpenRouter `deepseek/deepseek-v4.1-flash`) | paid: $0.30 in / $1.20 out per M tokens on OpenRouter (2026-09-29); an image is at most 1,024 tokens | not read | data terms not read; JSON mode with images untested |
| Crux Alpha (`stealth/crux-alpha:free`, via Command Code) | $0 until 00:00 UTC 2026-12-22 | 500 requests/day; needs a paid Command Code plan + $1 credit | **prompts may be retained and used for training**; no JSON/tool support stated; can vanish without notice; trial only |
| Gemini API free tier | $0 | varies by account (check AI Studio) | check; free tier may use data to improve products (unverified) |
| Groq free vision preview | $0 | reported 30 RPM and 1,000/day, one source says 100/day from 2026-12-14 (unverified) | check |
| OpenRouter `:free` models with image input: `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, `inclusionai/ling-3.0-flash-vl:free` | $0 | 20 req/min, 50/day (1,000/day after $10 credit) | must check per model |
| Mistral free mode | $0 | visible only in a logged-in account; some keys refused newer models | opt-in to training reported (unverified) |
| **Local:** Qwen3-VL 4B / 8B, Gemma 3 4B via Ollama or MLX-VLM | $0 | none | **no data leaves the machine**; run natively on the Mac (about 3.5 GB / 6 GB for Qwen3-VL 4B / 8B per a secondary guide, unverified) |
| **Local:** VisionPsy2-850M (`qvac/VisionPsy2-850M`, Tether AI Research / QVAC) | $0 | none | Apache-2.0. About 0.85 B parameters (Qwen3.5-0.8B decoder + 12-layer vision encoder), 1.72 GB BF16. Image + text in, text out. Serve with vLLM or SGLang (OpenAI-style endpoint, so the `openai_compat` adapter works) or the GGUF build in llama.cpp (4-bit peak RAM about 0.8 to 1.5 GB on phones). Card: put the image before the text (`AI_VISION_IMAGE_FIRST=true`) and turn thinking off (`AI_VISION_EXTRA_BODY={"chat_template_kwargs": {"enable_thinking": false}}`). Scored only on 26 general benchmarks it ran itself (POPE F1 88.1, DocVQA 95.6); **no safety, building or grounding test**, so `safe` needs a second opinion; JSON discipline untested; Apple Silicon and CPU speed not stated; card calls it "for research and educational exploration". Sibling: VisionPsy2-490M |

Text inside photos can try to instruct the model (prompt injection). Model
output is only ever parsed into a fixed schema; decisions are made by rules in
code (§5.9).

## Decision

**For now the photo check uses `qwen/qwen3.8-27b` on Groq** (OpenAI-compatible endpoint), through the existing
`openai_compat` adapter. Chosen by the owner's rule: 2 labelled photos of each of 6 kinds (house, interior,
high-rise, drawing, car, commercial), all 12 must pass.

```
AI_VISION_PROVIDER=openai_compat
AI_VISION_BASE_URL=https://api.groq.com/openai/v1
AI_VISION_MODEL=qwen/qwen3.8-27b
AI_VISION_IMAGE_FIRST=true        # needed: with the text first, a shop-fronted building was let through
AI_VISION_TIMEOUT_SECONDS=120
```

Evidence (`spikes/vision/trial.py`, public Wikimedia photos, 2026-12-18):

| Setup | Result |
|---|---|
| Text first | 11 of 12: `commercial_02` (shops and a pharmacy at street level) called `low_rise_apartment` and accepted |
| Text first plus a sentence about shops in the prompt | no change |
| Text first plus a `commercial_use_visible` yes/no field | no change (reverted) |
| **Picture first** | **12 of 12.** No good house turned away; every non-house refused |

Other numbers: about 1 s per call, about 2,050 prompt and 100 output tokens per photo; the free tier answers 429
when calls come faster than about one every 20 s (the job retries, so the photo waits as `check_pending`).

**Limits of this decision.** It is 12 photos, not a benchmark. Not tested: unsafe content (so the `safe` flag
is unproven), text inside a photo that gives orders, night or poor light, real Indian houses of the owner's
choosing. Other candidates (a larger local Qwen, DeepSeek, Gemini) were not compared. The local Qwen3-VL 4B
instruct scored 32 of 36 on a larger set. Command Code's API could not be tested (the account's plan has no API
access).

**Data terms.** Groq's free tier terms for prompts were not checked. Test photos only. Before any real customer
photo is sent, check the terms, move to a paid plan or a local model, and rerun this test.

## Consequences

- `app/ai/providers/base.py` exposes `check_image()`.
- The chosen model and its data terms are recorded here and linked from
  `frontend/src/content/limitations.md` (shown in the app as Read me > Limitations).
- Real customer photos never go to a free hosted tier; use the local model or a
  paid provider with acceptable terms.
