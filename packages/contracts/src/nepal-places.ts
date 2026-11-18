/** Nepal's 7 provinces, all 77 districts, and the major cities in each (with their district). */
export interface NepalProvince {
  name: string;
  districts: readonly string[];
  cities: readonly { name: string; district: string }[];
}

export const NEPAL_PROVINCES: readonly NepalProvince[] = [
  {
    name: 'Koshi',
    districts: [
      'Bhojpur',
      'Dhankuta',
      'Ilam',
      'Jhapa',
      'Khotang',
      'Morang',
      'Okhaldhunga',
      'Panchthar',
      'Sankhuwasabha',
      'Solukhumbu',
      'Sunsari',
      'Taplejung',
      'Terhathum',
      'Udayapur',
    ],
    cities: [
      { name: 'Biratnagar', district: 'Morang' },
      { name: 'Dharan', district: 'Sunsari' },
      { name: 'Itahari', district: 'Sunsari' },
      { name: 'Inaruwa', district: 'Sunsari' },
      { name: 'Damak', district: 'Jhapa' },
      { name: 'Birtamod', district: 'Jhapa' },
      { name: 'Mechinagar', district: 'Jhapa' },
      { name: 'Bhadrapur', district: 'Jhapa' },
      { name: 'Urlabari', district: 'Morang' },
      { name: 'Ilam', district: 'Ilam' },
      { name: 'Dhankuta', district: 'Dhankuta' },
      { name: 'Gaighat', district: 'Udayapur' },
      { name: 'Phidim', district: 'Panchthar' },
    ],
  },
  {
    name: 'Madhesh',
    districts: ['Bara', 'Dhanusha', 'Mahottari', 'Parsa', 'Rautahat', 'Saptari', 'Sarlahi', 'Siraha'],
    cities: [
      { name: 'Birgunj', district: 'Parsa' },
      { name: 'Janakpur', district: 'Dhanusha' },
      { name: 'Kalaiya', district: 'Bara' },
      { name: 'Jitpur Simara', district: 'Bara' },
      { name: 'Rajbiraj', district: 'Saptari' },
      { name: 'Lahan', district: 'Siraha' },
      { name: 'Siraha', district: 'Siraha' },
      { name: 'Malangwa', district: 'Sarlahi' },
      { name: 'Gaur', district: 'Rautahat' },
      { name: 'Jaleshwar', district: 'Mahottari' },
    ],
  },
  {
    name: 'Bagmati',
    districts: [
      'Bhaktapur',
      'Chitwan',
      'Dhading',
      'Dolakha',
      'Kathmandu',
      'Kavrepalanchok',
      'Lalitpur',
      'Makwanpur',
      'Nuwakot',
      'Ramechhap',
      'Rasuwa',
      'Sindhuli',
      'Sindhupalchok',
    ],
    cities: [
      { name: 'Kathmandu', district: 'Kathmandu' },
      { name: 'Lalitpur', district: 'Lalitpur' },
      { name: 'Bhaktapur', district: 'Bhaktapur' },
      { name: 'Kirtipur', district: 'Kathmandu' },
      { name: 'Tokha', district: 'Kathmandu' },
      { name: 'Budhanilkantha', district: 'Kathmandu' },
      { name: 'Madhyapur Thimi', district: 'Bhaktapur' },
      { name: 'Bharatpur', district: 'Chitwan' },
      { name: 'Ratnanagar', district: 'Chitwan' },
      { name: 'Hetauda', district: 'Makwanpur' },
      { name: 'Banepa', district: 'Kavrepalanchok' },
      { name: 'Dhulikhel', district: 'Kavrepalanchok' },
      { name: 'Panauti', district: 'Kavrepalanchok' },
      { name: 'Bidur', district: 'Nuwakot' },
      { name: 'Charikot', district: 'Dolakha' },
    ],
  },
  {
    name: 'Gandaki',
    districts: [
      'Baglung',
      'Gorkha',
      'Kaski',
      'Lamjung',
      'Manang',
      'Mustang',
      'Myagdi',
      'Nawalpur',
      'Parbat',
      'Syangja',
      'Tanahun',
    ],
    cities: [
      { name: 'Pokhara', district: 'Kaski' },
      { name: 'Damauli', district: 'Tanahun' },
      { name: 'Gorkha', district: 'Gorkha' },
      { name: 'Baglung', district: 'Baglung' },
      { name: 'Waling', district: 'Syangja' },
      { name: 'Putalibazar', district: 'Syangja' },
      { name: 'Kawasoti', district: 'Nawalpur' },
      { name: 'Besisahar', district: 'Lamjung' },
      { name: 'Beni', district: 'Myagdi' },
      { name: 'Kusma', district: 'Parbat' },
    ],
  },
  {
    name: 'Lumbini',
    districts: [
      'Arghakhanchi',
      'Banke',
      'Bardiya',
      'Dang',
      'Gulmi',
      'Kapilvastu',
      'Parasi',
      'Palpa',
      'Pyuthan',
      'Rolpa',
      'Rukum East',
      'Rupandehi',
    ],
    cities: [
      { name: 'Butwal', district: 'Rupandehi' },
      { name: 'Bhairahawa', district: 'Rupandehi' },
      { name: 'Tilottama', district: 'Rupandehi' },
      { name: 'Nepalgunj', district: 'Banke' },
      { name: 'Kohalpur', district: 'Banke' },
      { name: 'Ghorahi', district: 'Dang' },
      { name: 'Tulsipur', district: 'Dang' },
      { name: 'Tansen', district: 'Palpa' },
      { name: 'Taulihawa', district: 'Kapilvastu' },
      { name: 'Gulariya', district: 'Bardiya' },
      { name: 'Parasi', district: 'Parasi' },
      { name: 'Sandhikharka', district: 'Arghakhanchi' },
      { name: 'Tamghas', district: 'Gulmi' },
    ],
  },
  {
    name: 'Karnali',
    districts: [
      'Dailekh',
      'Dolpa',
      'Humla',
      'Jajarkot',
      'Jumla',
      'Kalikot',
      'Mugu',
      'Rukum West',
      'Salyan',
      'Surkhet',
    ],
    cities: [
      { name: 'Birendranagar', district: 'Surkhet' },
      { name: 'Dailekh', district: 'Dailekh' },
      { name: 'Jumla', district: 'Jumla' },
      { name: 'Salyan', district: 'Salyan' },
      { name: 'Jajarkot', district: 'Jajarkot' },
      { name: 'Musikot', district: 'Rukum West' },
    ],
  },
  {
    name: 'Sudurpashchim',
    districts: [
      'Achham',
      'Baitadi',
      'Bajhang',
      'Bajura',
      'Dadeldhura',
      'Darchula',
      'Doti',
      'Kailali',
      'Kanchanpur',
    ],
    cities: [
      { name: 'Dhangadhi', district: 'Kailali' },
      { name: 'Tikapur', district: 'Kailali' },
      { name: 'Mahendranagar', district: 'Kanchanpur' },
      { name: 'Dadeldhura', district: 'Dadeldhura' },
      { name: 'Dipayal', district: 'Doti' },
      { name: 'Baitadi', district: 'Baitadi' },
    ],
  },
];

/** Places a seller can pick in a province: its cities first, then its districts (no duplicates). */
export function placesIn(province: string): string[] {
  const p = NEPAL_PROVINCES.find((x) => x.name === province);
  if (!p) return [];
  return [...new Set([...p.cities.map((c) => c.name), ...p.districts])];
}

/** The province a city or district belongs to (case-insensitive), if known. */
export function provinceOf(place: string): string | undefined {
  const q = place.trim().toLowerCase();
  return NEPAL_PROVINCES.find(
    (p) => p.districts.some((d) => d.toLowerCase() === q) || p.cities.some((c) => c.name.toLowerCase() === q),
  )?.name;
}
