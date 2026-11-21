import { OG_SIZE, ogCard } from '@/lib/og';

export const alt = 'Pikzu: pre-loved finds in Nepal, each with a real video';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default function Image() {
  return ogCard({
    eyebrow: 'Buyer Protection on every order',
    title: 'Real videos. Real items.',
    subtitle: 'Buy and sell pre-loved finds across Nepal. Your money is held until you confirm the item.',
  });
}
