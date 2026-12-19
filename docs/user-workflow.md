# User workflow

The project page is a wizard (plan section 3). Each step can be revisited. This file grows
with each phase; so far steps 1 to 4 exist.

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
   WebP, HEIC), the picture must be at least 480 pixels on the short side and 640 on the
   long side (portrait or landscape), not blurry, and not larger than 15 MB. Below 720 x 1000 it
   is kept with the note "The photo is small" (the outlines will be less exact). A photo is never
   made bigger: that adds no detail. A photo that fails is refused straight away, saying how big
   it is and how big it must be, with a tip (photos sent by WhatsApp and screenshots are often too small). Dark, washed-out, slightly blurry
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

## 3. Outline the parts

Pick a photo, pick what you are outlining (wall, window, door, balcony, parapet, compound wall,
pillar, railing, roof edge, or a tree, car or pole standing in front), press **Draw**, click
around it and double-click (or press Enter) to finish. Then:

- drag the white handles to reshape; click a small circle on a side to add a handle;
  double-click, or press and hold on a phone, to remove one; drag the whole shape to move it;
- say what each outline is and its details (for example a railing's height, whether a
  parapet counts both sides, how many faces of a pillar are painted);
- **Bring forward / Send back** sets which shape is on top; tick or untick a part to show or
  hide it; **Undo** and **Redo** step back and forward (also Ctrl+Z);
- **Save** keeps your work. If the project changed in another window you are told, and the
  latest version is loaded.

Windows, doors and gates are cut out of the wall around them. Trees, cars and poles are marked
so they are not counted as wall.

## 4. Measure

1. **Add a wall** and drag its four numbered corners onto the corners of the wall in the photo.
2. Tell the app how big it is: its width and height, or a length across and one up (a door you
   measured works well), or a standard door as the ruler (about 3 ft by 7 ft), or just one
   length (not for walls seen from a steep angle). The app shows how rough each choice is.
3. Say what to do with each side of the house: measure it from its photo, copy another side,
   type its size, or leave it out. A side is never dropped silently: anything not measured is
   listed with a warning.
4. Read the totals in square feet (square metres beside them) with a plus-or-minus.
