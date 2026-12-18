# User workflow

The project page is a wizard (plan section 3). Each step can be revisited. This file grows
with each phase; so far steps 1 and 2 exist.

## 1. Project details

Name, number of storeys, how the walls are today (new plaster, painted and good, painted and
peeling, bare brick) and whether areas are shown in square feet or square metres.

## 2. Upload photos

### How to take a good photo (shown in the app)

- Stand across the road, far enough to fit the whole house in the picture.
- Use daylight, with the sun behind you.
- Hold the phone upright and level.
- Take one photo of each side: front, left, right and back.

### What the app does with a photo

1. **Local checks, at once** (no AI): the file type is read from its contents (JPEG, PNG,
   WebP, HEIC), the picture must be at least 720 pixels on the short side and 1000 on the
   long side (portrait or landscape), not blurry, and not larger than 15 MB. A photo that
   fails is refused straight away with a reason and a tip. Dark, washed-out, slightly blurry
   or repeated photos are kept with a note.
2. **Clean-up:** the photo is turned upright, and all hidden information, including the
   location, is removed from every stored copy. Three copies are kept: the full-size photo, a
   working copy of at most 2048 pixels (the picture everything is drawn on) and a small
   thumbnail.
3. **Automatic check, in the background:** one question to a vision model: is this a real
   photo of the outside of a house or small low-rise building, is it safe, is the whole house
   in the picture. Rules in the app decide the outcome; the model's own words are never used.
   - **Looks good**, **usable with notes** (for example: more than one building, part of the
     house cut off, taken at a steep angle, in the dark), or **can't be used** (an interior, a
     drawing or screenshot, a high-rise or shop, unsafe content).
   - If the check can't run (switched off, over the daily limit, service down), the photo is
     kept as **automatic check delayed**. You can carry on drawing and measuring and press
     **Check again** later.
4. **Side of the house:** each photo is tagged front, left, right or back. The app shows which
   sides still have no photo.

An administrator sets the limits for automatic checks under **Settings**.
