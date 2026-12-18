# Browser tests

Two scripts drive the real app in a real browser (sign up, upload, outline, measure) against the
local stack. They caught three bugs the unit tests could not (quick clicks ended an outline early,
a new wall's own id was refused, clicking before the saved work arrived lost the edit).

```bash
make up                        # the stack must be running
cd e2e && npm install
E2E_PHOTO=/path/to/house.jpg npm run desktop
E2E_PHOTO=/path/to/house.jpg npm run phone     # 390 px wide screen with touch
E2E_PHOTO=/path/to/house.jpg npm run materials # steps 5 to 8 end to end: material, preview, estimate, report
E2E_PHOTO=/path/to/house.jpg npm run phone-steps # steps 5 to 8 on a phone
E2E_PHOTOS="a.jpg=accept,b.jpg=reject" npm run real-vision # what the screen says for each photo, with the configured check model
```

- `E2E_PHOTO`: a house photo of at least 720 x 1000 pixels (not kept in the repo).
- `E2E_CHANNEL`: the installed browser to use: `chrome` (default), `msedge`.
- `E2E_BASE`: the web address (default http://localhost:5173).
- Screenshots go to `e2e/shots/` (not committed).

They use the fake photo-check model, so run them with `AI_VISION_PROVIDER=fake` (the default).
