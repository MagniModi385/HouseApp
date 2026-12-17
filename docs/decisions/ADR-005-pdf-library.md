# ADR-005: PDF report library
Date: 2026-12-18 · Status: Accepted

## Context

The report must embed images, tables, formulas and a blank contractor-notes
page, keep files under 5 MB, and render inside the worker container. The plan
(P9.1) assumes WeasyPrint, which needs Pango/Cairo system packages in the
Dockerfile.

Options considered:

| Option | Quality (measured) | Latency | Cost | Licence | Notes |
|---|---|---|---|---|---|
| WeasyPrint (HTML + CSS → PDF) | not measured | target < 20 s | $0 | BSD-3-Clause (WeasyPrint); system deps Pango/Cairo LGPL | HTML templates are easy to maintain and test; images via file/bytes |
| ReportLab (direct drawing) | not measured | fast | $0 | BSD | Powerful but layout code is verbose; harder to keep readable |
| Playwright/Chromium headless | not measured | slow, ~300 MB image | $0 | Apache-2.0 | Heavy for one EC2 instance; browser security surface |
| Cloud PDF service | not measured | low | per document | proprietary | Extra dependency and data leaves the host |

## Decision

Use WeasyPrint in the worker, rendering `templates/report.html`. The Dockerfile
installs the Pango/Cairo packages. Images are read from object storage directly
(no presigned URLs inside the PDF) and compressed for print.

## Consequences

- Phase 1 Dockerfile includes the WeasyPrint system dependencies so Phase 9
  does not change the base image.
- A golden-file test renders a small report in CI; final layout checks in P9.
- If PDF time exceeds the 20 s target, profile before switching library.
