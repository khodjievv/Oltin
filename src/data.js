// Demo listings — fictional properties for illustration.
// Prices in USD. UZS shown with an approximate exchange rate.
export const UZS_RATE = 12750;

export const TYPES = ['Villa', 'Penthouse', 'Mansion', 'Sky Apartment'];

export const PROPERTIES = [
  {
    id: 'chorvoq-cascade-house',
    title: 'Cascade House',
    type: 'Villa',
    district: 'Tashkent Region',
    price: 3950000,
    area: 860,
    plot: 4200,
    beds: 6,
    baths: 7,
    levels: 3,
    year: 2026,
    status: 'Exclusive',
    featured: true,
    coords: [41.6253, 70.0371],
    description:
      'Two glass pavilions joined by a three-storey water wall, in a wooded valley near Chorvoq. The cascade falls into a stepped pool and a stone-lined stream that runs through the garden.',
    features: ['Three-storey water wall', 'Stepped infinity pool', 'Stone stream garden', 'Floor-to-ceiling glass', 'Mountain views', 'Garage for 4 cars', 'Guest pavilion', 'Spa'],
    model: { kind: 'villa', floors: 3, width: 20, depth: 12, palette: 'wood', seed: 23, mountains: true },
  },
  {
    id: 'qibray-water-pavilion',
    title: 'Water Pavilion Villa',
    type: 'Villa',
    district: 'Qibray',
    price: 2780000,
    area: 640,
    plot: 2600,
    beds: 5,
    baths: 6,
    levels: 2,
    year: 2025,
    status: 'New',
    coords: [41.3905, 69.4402],
    description:
      'A low pavilion of glass and travertine around a long reflecting pool, with a water curtain falling from the roof edge and a sunken lounge on the water.',
    features: ['Water curtain', 'Reflecting pool', 'Sunken lounge', 'Tropical garden', 'Outdoor kitchen', 'Garage for 3 cars'],
    model: { kind: 'villa', floors: 2, width: 18, depth: 11, palette: 'white', seed: 29 },
  },
  {
    id: 'oltin-sky-penthouse',
    title: 'Oltin Sky Penthouse',
    type: 'Penthouse',
    district: 'Tashkent City',
    price: 4850000,
    area: 620,
    beds: 5,
    baths: 6,
    levels: 2,
    year: 2025,
    status: 'Exclusive',
    featured: true,
    coords: [41.3162, 69.2489],
    description:
      'A two-level crown residence above the Tashkent City skyline. Floor-to-ceiling glass on all four sides, a private rooftop infinity pool and a direct-access private elevator.',
    features: ['Rooftop infinity pool', '360° skyline views', 'Private elevator', 'Smart home', '24/7 concierge', '4 parking spaces', 'Wine cellar', 'Spa & hammam'],
    model: { kind: 'tower', floors: 38, width: 18, shape: 'square', highlight: 'top', palette: 'dark', seed: 11 },
  },
  {
    id: 'yunusabad-glass-villa',
    title: 'Yunusabad Glass Villa',
    type: 'Villa',
    district: 'Yunusabad',
    price: 2350000,
    area: 780,
    plot: 1500,
    beds: 6,
    baths: 7,
    levels: 2,
    year: 2024,
    status: 'New',
    featured: true,
    coords: [41.3655, 69.2871],
    description:
      'A contemporary cantilevered villa with a fully glazed ground floor that opens onto a 14-metre pool terrace and mature gardens.',
    features: ['Heated pool', 'Glass living pavilion', 'Home cinema', 'Garage for 3 cars', 'Landscaped garden', 'Staff quarters'],
    model: { kind: 'villa', floors: 2, width: 18, depth: 11, palette: 'white', seed: 3 },
  },
  {
    id: 'mirabad-heritage-mansion',
    title: 'Mirabad Heritage Mansion',
    type: 'Mansion',
    district: 'Mirabad',
    price: 5900000,
    area: 1450,
    plot: 4200,
    beds: 8,
    baths: 10,
    levels: 3,
    year: 2021,
    status: 'Exclusive',
    featured: true,
    coords: [41.2937, 69.2795],
    description:
      'A neoclassical estate on a quiet, tree-lined street in Mirabad. Columned portico, ceremonial fountain court, ballroom and private guest wings.',
    features: ['Fountain court', 'Ballroom', 'Two guest wings', 'Indoor pool', 'Library', 'Security lodge', 'Gated driveway'],
    model: { kind: 'mansion', palette: 'cream', seed: 2 },
  },
  {
    id: 'charvak-lakeside-retreat',
    title: 'Charvak Lakeside Retreat',
    type: 'Villa',
    district: 'Tashkent Region',
    price: 1950000,
    area: 520,
    plot: 2400,
    beds: 5,
    baths: 5,
    levels: 2,
    year: 2023,
    status: 'For Sale',
    coords: [41.6205, 69.9512],
    description:
      'A timber-and-stone weekend retreat facing the turquoise waters of Charvak, framed by the Western Tian Shan. About 90 minutes from the city centre.',
    features: ['Lake frontage', 'Mountain views', 'Outdoor pool', 'Fire pit terrace', 'Sauna', 'Boat mooring'],
    model: { kind: 'villa', floors: 2, width: 15, depth: 10, palette: 'wood', seed: 9, mountains: true, lake: true },
  },
  {
    id: 'crown-twist-residence',
    title: 'Crown Twist Residence',
    type: 'Penthouse',
    district: 'Mirzo Ulugbek',
    price: 3200000,
    area: 440,
    beds: 4,
    baths: 5,
    levels: 2,
    year: 2026,
    status: 'New',
    coords: [41.3383, 69.3349],
    description:
      'A sculptural twisting tower whose top two floors form a single sky residence with wrap-around terraces and a plunge pool.',
    features: ['Wrap-around terrace', 'Plunge pool', 'Chef’s kitchen', 'Private gym', 'Smart glass', '3 parking spaces'],
    model: { kind: 'tower', floors: 32, width: 16, shape: 'twist', highlight: 'top', palette: 'white', seed: 21 },
  },
  {
    id: 'botanical-garden-villa',
    title: 'Botanical Garden Villa',
    type: 'Villa',
    district: 'Mirzo Ulugbek',
    price: 2750000,
    area: 910,
    plot: 1800,
    beds: 6,
    baths: 8,
    levels: 3,
    year: 2025,
    status: 'For Sale',
    coords: [41.3437, 69.3212],
    description:
      'A three-level dark-stone villa beside the botanical garden, with stacked terraces, a rooftop lounge and a lap pool lined with cypress.',
    features: ['Lap pool', 'Rooftop lounge', 'Elevator', 'Spa level', 'Wine room', 'Smart security'],
    model: { kind: 'villa', floors: 3, width: 17, depth: 11, palette: 'dark', seed: 14 },
  },
  {
    id: 'ankhor-riverside-sky',
    title: 'Ankhor Riverside Sky Residence',
    type: 'Sky Apartment',
    district: 'Shaykhantahur',
    price: 1250000,
    area: 310,
    beds: 4,
    baths: 4,
    levels: 1,
    year: 2025,
    status: 'For Sale',
    coords: [41.3239, 69.2412],
    description:
      'A full-floor residence on level 18 of a rounded glass tower overlooking the Ankhor canal, with a private lift lobby and panoramic glazing.',
    features: ['Full-floor layout', 'Private lift lobby', 'Canal views', 'Residents’ pool', 'Fitness club', '2 parking spaces'],
    model: { kind: 'tower', floors: 28, width: 17, shape: 'round', highlight: 18, palette: 'white', seed: 31 },
  },
  {
    id: 'durmen-grand-estate',
    title: 'Durmen Grand Estate',
    type: 'Mansion',
    district: 'Qibray',
    price: 7400000,
    area: 2100,
    plot: 8000,
    beds: 10,
    baths: 12,
    levels: 3,
    year: 2022,
    status: 'Exclusive',
    featured: true,
    coords: [41.3746, 69.3651],
    description:
      'A grand country estate on almost a hectare of parkland on the city’s north-eastern edge, with formal gardens, staff residence and a tennis court.',
    features: ['Formal gardens', 'Tennis court', 'Staff residence', 'Indoor & outdoor pools', 'Cinema', 'Helipad-ready lawn'],
    model: { kind: 'mansion', palette: 'stone', seed: 8, grand: true },
  },
  {
    id: 'yakkasaray-courtyard-villa',
    title: 'Yakkasaray Courtyard Villa',
    type: 'Villa',
    district: 'Yakkasaray',
    price: 1680000,
    area: 560,
    plot: 1100,
    beds: 5,
    baths: 6,
    levels: 2,
    year: 2023,
    status: 'For Sale',
    coords: [41.2851, 69.2558],
    description:
      'A warm travertine villa inspired by the traditional hovli courtyard, minutes from the city centre, with a shaded pool garden.',
    features: ['Courtyard garden', 'Pool', 'Summer kitchen', 'Guest suite', 'Garage for 2 cars'],
    model: { kind: 'villa', floors: 2, width: 16, depth: 10, palette: 'stone', seed: 5 },
  },
  {
    id: 'tashkent-city-crown',
    title: 'Tashkent City Crown Penthouse',
    type: 'Penthouse',
    district: 'Tashkent City',
    price: 6300000,
    area: 890,
    beds: 6,
    baths: 7,
    levels: 2,
    year: 2026,
    status: 'Exclusive',
    coords: [41.3141, 69.2452],
    description:
      'The highest private residence in the district: a cylindrical glass crown with a sky garden, infinity pool and unobstructed views to the mountains.',
    features: ['Sky garden', 'Infinity pool', 'Private elevator', 'Staff suite', 'Panoramic glazing', '5 parking spaces'],
    model: { kind: 'tower', floors: 48, width: 20, shape: 'round', highlight: 'top', palette: 'dark', seed: 41 },
  },
  {
    id: 'chimgan-alpine-villa',
    title: 'Chimgan Hillside Villa',
    type: 'Villa',
    district: 'Tashkent Region',
    price: 1450000,
    area: 430,
    plot: 2000,
    beds: 4,
    baths: 4,
    levels: 2,
    year: 2024,
    status: 'New',
    coords: [41.5531, 70.0167],
    description:
      'A stone-and-glass villa set into the slope above the Chimgan valley, with a covered terrace, a cobbled forecourt and the mountains behind.',
    features: ['Heated pool', 'Ski-room', 'Fireplace lounge', 'Mountain views', 'Sauna'],
    model: { kind: 'villa', floors: 2, width: 14, depth: 9, palette: 'wood', seed: 17, mountains: true },
  },
  {
    id: 'mirabad-embassy-sky',
    title: 'Mirabad Embassy Row Sky Apartment',
    type: 'Sky Apartment',
    district: 'Mirabad',
    price: 980000,
    area: 245,
    beds: 3,
    baths: 3,
    levels: 1,
    year: 2024,
    status: 'For Sale',
    coords: [41.2989, 69.2702],
    description:
      'A refined three-bedroom residence on level 14 in a boutique tower in Mirabad’s diplomatic quarter, with hotel-style services.',
    features: ['Hotel services', 'Terrace', 'Residents’ spa', 'Concierge', '2 parking spaces'],
    model: { kind: 'tower', floors: 22, width: 15, shape: 'square', highlight: 14, palette: 'stone', seed: 51 },
  },
];

export const DISTRICTS = [...new Set(PROPERTIES.map((p) => p.district))].sort();

export const PRICE_RANGES = [
  { id: 'any', label: 'Any budget', min: 0, max: Infinity },
  { id: 'lt15', label: 'Under $1.5M', min: 0, max: 1500000 },
  { id: '15-3', label: '$1.5M – $3M', min: 1500000, max: 3000000 },
  { id: '3-5', label: '$3M – $5M', min: 3000000, max: 5000000 },
  { id: 'gt5', label: '$5M +', min: 5000000, max: Infinity },
];

// Real photography (Unsplash licence). Listings are fictional; photos are illustrative.
// local pictures (owner's own) are served as they are
/** homes with an AI fly-in video: id → folder in public/fly/ (intro-hd.mp4, intro-sd.mp4, intro-first.jpg) */
export const FLY_VIDEOS = {
  'chorvoq-cascade-house': 'cascade-house',
};
/** homes with a video tour filmed from their 3D model: public/video/<id>.mp4 and <id>.jpg (made by scripts/video-tours.mjs) */
export const VIDEO_TOURS = ['chorvoq-cascade-house', 'qibray-water-pavilion', 'oltin-sky-penthouse', 'yunusabad-glass-villa', 'mirabad-heritage-mansion', 'charvak-lakeside-retreat', 'crown-twist-residence', 'botanical-garden-villa', 'ankhor-riverside-sky', 'durmen-grand-estate', 'yakkasaray-courtyard-villa', 'tashkent-city-crown', 'chimgan-alpine-villa', 'mirabad-embassy-sky'];

export const photoUrl = (id, w = 1600) => (id.startsWith('/') ? id : `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`);
const PHOTOS = {
  'chorvoq-cascade-house': ['/img/cascade-house.jpg', '/img/water-pavilion.jpg', '1613490493576-7fde63acd811'],
  'qibray-water-pavilion': ['/img/water-pavilion.jpg', '1613977257365-aaae5a9817ff', '1600210491892-03d54c0aaf87'],
  'oltin-sky-penthouse': ['1776361964513-86fba5039617', '1568115286680-d203e08a8be6', '1747380755783-61befe9b3da7'],
  'yunusabad-glass-villa': ['1580587771525-78b9dba3b914', '1613490493576-7fde63acd811', '1757524503555-b62633f47670'],
  'mirabad-heritage-mansion': ['1566908829550-e6551b00979b', '1608660904077-ec4c96ebe2f7', '1600210491892-03d54c0aaf87'],
  'charvak-lakeside-retreat': ['1599777560450-e462cffc5368', '1544984243-ec57ea16fe25', '1578439297699-eb414262c2de'],
  'crown-twist-residence': ['1776363497229-616cc7a541fe', '1776362355123-ca966d36e29c', '1565623833408-d77e39b88af6'],
  'botanical-garden-villa': ['1748063578185-3d68121b11ff', '1757356657991-c3fd6e2e812e', '1613553507747-5f8d62ad5904'],
  'ankhor-riverside-sky': ['1758448511322-8bfc73daf606', '1583847268964-b28dc8f51f92', '1568115286680-d203e08a8be6'],
  'durmen-grand-estate': ['1756064173162-326c8e85215d', '1593714604578-d9e41b00c6c6', '1505843513577-22bb7d21e455'],
  'yakkasaray-courtyard-villa': ['1416331108676-a22ccb276e35', '1613977257365-aaae5a9817ff', '1600210491892-03d54c0aaf87'],
  'tashkent-city-crown': ['1747380755783-61befe9b3da7', '1776361964513-86fba5039617', '1776362355123-ca966d36e29c'],
  'chimgan-alpine-villa': ['1623298317883-6b70254edf31', '1561027509-ec65ce5574f9', '1561026555-13539e82532f', '1757524503555-b62633f47670'],
  'mirabad-embassy-sky': ['1565623833408-d77e39b88af6', '1758448511322-8bfc73daf606', '1583847268964-b28dc8f51f92'],
};
PROPERTIES.forEach((p) => (p.photos = PHOTOS[p.id] || []));

// Administration / help desk. Replace with the real numbers before going live.
export const CONTACT = {
  phone: '+998 71 200 00 00',
  telegram: 'https://t.me/OltinAssistantBot', // the Oltin assistant bot; the Help button opens it
  whatsapp: 'https://wa.me/',
  email: 'help@example.com',
  hours: 'Every day, 8:00 – 23:00 · urgent line 24/7',
  // Where viewing and call-back requests are sent (POST, JSON). Leave empty to keep them in the browser only.
  // For example a Formspree / Make / your own server URL. Do not put a Telegram bot token here: this file is public.
  inbox: '/api/site?a=lead', // the server saves the request and sends it to the admins' Telegram
  // shown on the About page only when filled in
  address: '',
  licence: '',
};

// Recently sold (demo markers on the map)
export const SOLD = [
  { title: 'Villa, Yunusabad', coords: [41.3712, 69.2954], price: 2100000, when: '2026-09' },
  { title: 'Penthouse, Tashkent City', coords: [41.3141, 69.2433], price: 3600000, when: '2026-10' },
  { title: 'Mansion, Mirabad', coords: [41.2931, 69.2795], price: 5200000, when: '2026-08' },
  { title: 'Villa, Mirzo Ulugbek', coords: [41.3398, 69.3352], price: 1750000, when: '2026-11' },
];
// Your live address (e.g. 'https://oltin.uz'). Used for link previews in Telegram/Instagram and the sitemap.
export const SITE = { url: 'https://oltin-rose.vercel.app' };
export const HERO_LISTING = 'chorvoq-cascade-house';

// ---------- owner accounts, plans and payment ----------
// firebase: paste the web app config from Firebase console → Project settings → Your apps.
//   These values are public by design (they only name the project); access is guarded by
//   firestore.rules and storage.rules. Never put a service-account key or bot token here.
//   Left empty, sign-in runs as a clearly marked demo that keeps everything in this browser.
// payme / click: your merchant ids from the Payme and Click business cabinets (public ids, not secret keys).
export const ACCOUNT = {
  firebase: {
    apiKey: 'AIzaSyDkMLwkG9XupTFVV2ZqCO6pHuYcBH6289Q',
    authDomain: 'oltin-877da.firebaseapp.com',
    projectId: 'oltin-877da',
    storageBucket: 'oltin-877da.firebasestorage.app',
    messagingSenderId: '838263862074',
    appId: '1:838263862074:web:6c1ad8b39790787dfb5603',
  },
  // sign-in buttons, in this order
  providers: ['google', 'apple', 'facebook', 'microsoft'],
  // prices in so'm; api/wallet.js has the same list (the server decides what is charged)
  plans: {
    free: { price: 0, photos: 5, days: 0 }, // days 0: no time limit
    pro: { price: 199000, photos: 10, days: 30 },
    proplus: { price: 250000, photos: 25, days: 30 },
  },
  minPhotos: 3,
  payme: { merchant: '' },
  click: { service: '', merchant: '' },
};
