/** Nepal address rules, identical to Android's AddressForm. */
export interface AddressDraft {
  recipientName: string;
  phone: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  tole: string;
  landmark: string;
}

export const EMPTY_ADDRESS: AddressDraft = {
  recipientName: '',
  phone: '',
  province: '3',
  district: 'Kathmandu',
  municipality: 'Kathmandu Metropolitan City',
  ward: '',
  tole: '',
  landmark: '',
};

export const PROVINCES = ['Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim'];

/** Field → message for every rule that fails (empty object = valid). */
export function addressErrors(a: AddressDraft): Partial<Record<keyof AddressDraft, string>> {
  const e: Partial<Record<keyof AddressDraft, string>> = {};
  if (a.recipientName.trim().length < 2) e.recipientName = 'Enter the recipient’s name';
  if (!/^9[678]\d{8}$/.test(a.phone)) e.phone = 'Enter a 10-digit mobile number starting 96, 97 or 98';
  const p = Number(a.province);
  if (!Number.isInteger(p) || p < 1 || p > 7) e.province = 'Choose a province';
  const w = Number(a.ward);
  if (!Number.isInteger(w) || w < 1 || w > 35) e.ward = 'Ward is 1–35';
  if (a.district.trim().length < 2) e.district = 'Choose a district';
  if (a.municipality.trim().length < 2) e.municipality = 'Enter the municipality';
  if (!a.tole.trim()) e.tole = 'Enter the tole or street';
  if (a.landmark.trim().length < 3) e.landmark = 'Add a landmark couriers can find';
  return e;
}

export const toAddressBody = (a: AddressDraft) => ({
  recipientName: a.recipientName.trim(),
  phone: a.phone,
  province: Number(a.province),
  district: a.district.trim(),
  municipality: a.municipality.trim(),
  ward: Number(a.ward),
  tole: a.tole.trim(),
  landmark: a.landmark.trim(),
});

/** A saved address back into form fields (for Edit). */
export const toAddressDraft = (a: ReturnType<typeof toAddressBody>): AddressDraft => ({
  recipientName: a.recipientName,
  phone: a.phone,
  province: String(a.province),
  district: a.district,
  municipality: a.municipality,
  ward: String(a.ward),
  tole: a.tole,
  landmark: a.landmark,
});

/** Promo codes: uppercase, max 20; Apply needs 3+ characters. */
export const normalizePromo = (raw: string) =>
  raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
