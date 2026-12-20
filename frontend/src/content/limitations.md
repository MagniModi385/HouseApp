# Limitations

Rennovate is a **planning assistant for one person, built and tested as a development project**. It helps you see a renovation and
get a first cost figure before talking to a contractor. It does not replace a site visit. Read this page before you rely on a number.

## What we use, and where it runs

| Job | What does it | Where it runs | What it is |
|---|---|---|---|
| Check that an upload is a usable house photo | **Qwen vision model** (`qwen/qwen3.8-27b`) through the **Groq** service | Groq's servers (the photo is sent over the internet) | The model only fills in a small form (is it a house, is it safe, is it cut off). Rules in the app decide; its own words are never shown or trusted. Free tier: about 95 photos a day and about 20 seconds between photos |
| Find the parts for me: boxes for windows and doors (and, less reliably, balconies, pillars, railings) | **OWLv2** (`google/owlv2-base-patch16-ensemble`) and **Grounding DINO** (`IDEA-Research/grounding-dino-base`) | On the Mac, on the CPU, in the segmentation container | Open models that find things from words such as "a window". Boxes that both find are marked as sure |
| Find the parts for me: the whole building | **Mask2Former** (`facebook/mask2former-swin-large-ade-semantic`) | Same container | Outlines "building" in a scene; it is used as the wall |
| Exact outline of each part, and Outline with help | **SAM 2.1 Tiny** (`facebook/sam2.1-hiera-tiny`) | Same container | Turns a box, or your click, into a precise shape. It cannot say what the shape is |
| Measuring | **No model**: plain geometry (a four-corner frame straightens the wall, your width and height give the scale) | The server | Every area carries a "± about 6%" band that follows it to the estimate |
| Materials advice | **No model**: a table of rules (about 20 materials, four climates and "not chosen") | The server | General rules such as "mild steel rusts near the sea" |
| The preview picture | **No model**: a drawing program that recolours the outlined parts and keeps the photo's own light and shade | The server (the worker) | It is not an AI-generated image |
| Cost and quantities | **No model**: sums with the rates you can see and change | The server | Rates are samples until you replace them |

Not used: **SAM 3** (Meta's text-prompted model, gated behind an approval) and any image-generation model. They are possible later.
The four part-finding models download about 3 GB on first start and then run offline, so those photos never leave the machine.
Only the photo check goes to an outside service.

## Photos

- Only **outside views of houses and small low-rise buildings**. Interiors, tall apartment blocks, shops, temples, drawings and screenshots are refused.
- **AI-made or rendered pictures are refused** as "not a real photo", even when they look like a house. Use a real photograph.
- The smallest accepted size is **640 × 480 pixels**; under about 1000 × 720 the photo is kept with a note, because outlines come out rougher.
  A photo is never made bigger. Photos sent through chat apps and screenshots are often too small: use the original.
- One photo is measured at a time. Parts that are hidden by trees, cars or people cannot be measured; outline the thing in front so it
  stays in front in the preview.
- A photo taken at a steep angle (from a corner) gives rough areas. Face the wall squarely, from across the road, with the whole house in view.

## Finding and outlining the parts

- **Find the parts for me is a first guess.** On our test photos it found most windows and doors and an outline of the whole building, but it also
  missed some (small high windows, arched doorways), suggested things that are not windows, and often drew the **wall with the roof and the steps
  inside it**. You are asked to tick, untick, drag and delete; nothing is used until you add it and press Save.
- Balconies, pillars and railings are suggested with low reliability ("check this one"); gates, parapets and roofs are suggested with low
  reliability too. A suggested railing is flattened to a straight line. A roof outline is flat, so a sloping roof's real area is a little more than shown.
- It takes **about 20 seconds** a photo on this machine's CPU, and the first request after a restart waits while the models load.

## Measuring

- The app **cannot read a real size from a photo alone**. It needs the wall's width and height from you, or a door (assumed 3 × 7 ft) or a length you
  know. A wrong typed number, or a door that is not standard, gives wrong areas: the ± band covers the method, not a typo.
- Each wall is treated as **one flat rectangle**. A house with a bay, an L-shape or a stepped front needs several walls (add each in More options),
  and curved walls are only approximated.
- The wall corners start as a guess made from your wall outline; **check that each dot is on a real corner** of the wall.
- Accuracy has been checked on **one real house** (a US bungalow with a measured drawing, areas within about 5 to 7 percent when the typed numbers
  were right). It has not yet been checked on a tape-measured Indian house.
- The other sides of the house are measured only if you add photos of them. "The same as the front" is an assumption, not a measurement.

## Materials and advice

- The catalogue is a **sample of about 20 materials** with sample prices. Colours are a short list.
- The advice (good choice, fine with care, think twice) comes from simple rules about climate, storeys and the kind of part. It is **not a structural
  or waterproofing survey**. Ask a contractor about weight, fire rating and fixing before you order anything.

## Preview

- The preview is **drawn by a program, not generated by AI**. Paint is a recolour that keeps the photo's shading; tiles, stone and panels are
  approximations of the finish. Real colours and textures will differ a little.
- Windows and doors are left as they are. Anything else you outline inside the wall (a balcony, a roof, a pillar) is left out of the wall's paint, and painted only when you choose a material for it. If the wall outline includes the roof and you have not outlined the roof, the roof is painted too; trim the outline or outline the roof.
- Light can come from the left or the right only. Shadows from the new materials are not redrawn.

## Cost

- **Prices, labour rates, waste and GST are samples** until you type your own ("Rates you can change"). Amounts are in rupees.
- The estimate gives a most-likely figure with a low and high; it is **advisory, not a quotation**. A contractor must measure and quote before any work.
- Scaffolding, access, removal of old finishes beyond the preparation line, permits and structural repairs are not included unless you add them.

## The report

- A PDF with your photos, preview, parts, measurements, what to buy, the cost, the rates used and the assumptions, plus a blank page for the contractor.
  It reflects the state of the project when you press **Make a report**; later changes need a new report (old ones are kept).

## How it is run, and what that means

- It runs on **one Mac at home**, in Docker, reached over the home network at an address like `http://192.168.1.9:8088`, and (when the owner opens it) through an
  **ngrok link** such as `https://xxxx.ngrok-free.app` that changes each time. On the home network the page is **plain http**, with no encryption: use it only on a network you trust.
  Through ngrok the link is https, but anyone who has it can register: do not put anything private in it. The Mac must be awake and the address should be fixed in the router.
- It is built for **one tester**: it has not been load tested, and there is **no password reset by e-mail**. Data lives in Docker volumes on that Mac and is
  backed up only when someone runs a backup.
- The photo check needs internet and a Groq key; without it the stand-in check accepts every photo.
- English only. Tested in Edge and Chrome on a computer and at phone width; other browsers have not been tested.

## Planned, not built

Finding every kind of part automatically (SAM 3 or a trained model), an AI "polish" of the preview, real material prices and GST per state, measuring from several
photos of one wall, and a hosted (EC2) version are possible next steps.
