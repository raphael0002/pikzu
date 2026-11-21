import { NEPAL_PROVINCES } from '@pikzu/contracts';

/**
 * Nepal-wide delivery coverage: every one of the 77 districts. Fees and ETAs are launch
 * placeholders by tier until the couriers' rate cards are signed; ops edit them in the admin
 * console (Couriers & zones). Pathao serves the Kathmandu Valley with its own zone ids; NCM
 * (Nepal Can Move) books to its district branch; Upaya is booked manually by ops.
 */
export const COURIER_SEEDS = [
  { code: 'pathao', name: 'Pathao', mode: 'api', sort: 1 },
  { code: 'ncm', name: 'Nepal Can Move (NCM)', mode: 'api', sort: 2 },
  { code: 'upaya', name: 'Upaya City Cargo', mode: 'manual', sort: 3 },
] as const;

const VALLEY = new Set(['Kathmandu', 'Lalitpur', 'Bhaktapur']);
const PATHAO_VALLEY: Record<string, string> = {
  Kathmandu: '65:1266', // New Road
  Lalitpur: '65:1270', // Patan
  Bhaktapur: '65:1693', // Bhaktapur Durbar Square
};
/** Courier hubs on the main highways: next-day/2-day trunk routes. */
const HUB = new Set([
  'Kaski',
  'Chitwan',
  'Morang',
  'Sunsari',
  'Jhapa',
  'Rupandehi',
  'Parsa',
  'Bara',
  'Banke',
  'Kailali',
  'Dhanusha',
  'Makwanpur',
  'Kavrepalanchok',
  'Tanahun',
  'Dang',
  'Surkhet',
  'Kanchanpur',
  'Nuwakot',
  'Dhading',
]);
/** Mountain and far-west districts: slower, pricier, no cash on delivery. */
const REMOTE = new Set([
  'Taplejung',
  'Solukhumbu',
  'Sankhuwasabha',
  'Rasuwa',
  'Manang',
  'Mustang',
  'Dolpa',
  'Mugu',
  'Humla',
  'Jumla',
  'Kalikot',
  'Bajura',
  'Bajhang',
  'Darchula',
  'Rukum East',
  'Rukum West',
  'Jajarkot',
]);

type Tier = 'valley' | 'hub' | 'standard' | 'remote';
type SeedCourier = (typeof COURIER_SEEDS)[number]['code'];
const tierOf = (district: string): Tier =>
  VALLEY.has(district) ? 'valley' : HUB.has(district) ? 'hub' : REMOTE.has(district) ? 'remote' : 'standard';

const RATES: Record<Tier, Partial<Record<SeedCourier, [fee: number, eta: number]>>> = {
  valley: { pathao: [10_000, 1], ncm: [10_000, 2], upaya: [12_000, 2] },
  hub: { ncm: [15_000, 3], upaya: [16_000, 3] },
  standard: { ncm: [18_000, 4], upaya: [20_000, 4] },
  remote: { ncm: [30_000, 7] },
};

export interface ZoneSeed {
  courier: SeedCourier;
  district: string;
  municipality: string;
  zoneCode: string;
  deliveryFeePaisa: number;
  etaDays: number;
  codSupported: boolean;
}

export const NATIONWIDE_ZONES: ZoneSeed[] = NEPAL_PROVINCES.flatMap((p) => p.districts).flatMap(
  (district) => {
    const tier = tierOf(district);
    return Object.entries(RATES[tier]).map(([courier, [fee, eta]]) => ({
      courier: courier as SeedCourier,
      district,
      municipality: '',
      zoneCode:
        courier === 'pathao'
          ? PATHAO_VALLEY[district]!
          : courier === 'ncm'
            ? district.toUpperCase()
            : district,
      deliveryFeePaisa: fee,
      etaDays: eta,
      codSupported: tier !== 'remote',
    }));
  },
);
