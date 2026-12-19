export interface SamplePhoto {
  file: string
  title: string
  level: 'Easy' | 'Medium' | 'Hard'
  size: string
  tryThis: string
  expect: string
  credit: string
  licence: string
  source: string
}

/** The sample photos in `public/samples/`. Each one was run through the app (photo check and Find the parts). */
export const SAMPLES: SamplePhoto[] = [
  {
    file: '01-gokarna-two-storey.jpg',
    title: 'Two-storey house, straight on (Gokarna)',
    level: 'Easy',
    size: '1024 × 768',
    tryThis:
      'The best first photo: taken square to the wall, clear windows and a balcony. Set the storeys to 2 in step 1.',
    expect:
      'Accepted with the note about a date stamp in the corner. Find the parts for me finds the wall, about six windows, a balcony and several doors; untick the odd extra door.',
    credit: 'Deepak Patil',
    licence: 'CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:A_Majestic_House_in_Gokarna_-_panoramio.jpg',
  },
  {
    file: '02-coronado-bungalow.jpg',
    title: 'One-storey bungalow (Coronado, California)',
    level: 'Easy',
    size: '2000 × 1602',
    tryThis:
      'A clean plastered wall with plain windows. Its front wall is about 24 ft wide (taken from the building’s measured drawing): put the wall corners on the wall, type 24 ft and about 13 ft, and compare the window areas.',
    expect: 'Accepted. The wall, five or six windows and two doors are found. A large photo that shows how a big file is shrunk.',
    credit: 'Historic American Buildings Survey, US National Park Service',
    licence: 'Public domain',
    source:
      'https://commons.wikimedia.org/wiki/File:NORTHEAST_FRONT_-_Heilman_Villas,_Bungalow,_1060_Seventh_Street,_Coronado,_San_Diego_County,_CA_HABS_CAL,37-CORO,3D-1.tif',
  },
  {
    file: '03-kalpakanchery-two-storey.jpg',
    title: 'Two-storey house with porch and car (Kalpakanchery)',
    level: 'Medium',
    size: '1280 × 960',
    tryThis:
      'A typical street photo. Set the storeys to 2 and the climate to Heavy rain. A tiled roof, a car and a railing show how the advice reacts.',
    expect:
      'Accepted with no notes. Parts found: the wall, windows, doors, a balcony, pillars and a railing. The wall guess covers only the lower floor: drag the top corners up to the top of the upper wall.',
    credit: 'Kambliyil',
    licence: 'CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:A_house_in_Kalpakanchery.jpg',
  },
  {
    file: '04-malappuram-stone-house.jpg',
    title: 'Stone house with arches (Malappuram)',
    level: 'Medium',
    size: '1200 × 2000',
    tryThis:
      'A tall portrait photo with arched doorways and a roof full of gables. Good for trying the wall corners and a stone or texture finish.',
    expect:
      'Accepted with the note that the house may be cut off. The big window and most doors are found; the small windows and one arch are often missed and the wall includes the roof, so move the top corners down to the eaves.',
    credit: 'Sidheeq',
    licence: 'CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:A_home_in_Malappuram,_Kerala.jpg',
  },
  {
    file: '05-veranda-bungalow.jpg',
    title: 'Old bungalow seen from a corner (veranda)',
    level: 'Hard',
    size: '1280 × 960',
    tryThis:
      'Taken at an angle, with a deep veranda and a roof that fills the picture. This is what the tips tell you not to do, so it shows the limits.',
    expect:
      'Accepted with the date-stamp note. Expect a rough wall, pillars suggested instead of windows, and wall areas that are only a rough guide.',
    credit: 'Premnath.T.Murkoth',
    licence: 'CC BY-SA 3.0',
    source:
      'https://commons.wikimedia.org/wiki/File:7-Edward_Brennen%27s_Bunglow._Later_Sub.collectors_Bunglow.jpg',
  },
  {
    file: '06-house-among-trees.jpg',
    title: 'House hidden behind trees',
    level: 'Hard',
    size: '1280 × 1024',
    tryThis:
      'Leaves cover most of the house. Use it to see the notes “house cut off” and “something in front”, and how much you have to correct by hand.',
    expect:
      'Accepted with notes. The finder still suggests a wall, windows and a door, but many are wrong or partial: tick only what is right and draw the rest yourself.',
    credit: 'Radhakrishnan kundukattil',
    licence: 'CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:9605965058_radhakrishnan_pazhayannur_(6).jpg',
  },
]
