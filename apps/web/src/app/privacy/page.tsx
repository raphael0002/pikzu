import type { Metadata } from 'next';
import { LegalDocument } from '@/components/legal-document';

export const metadata: Metadata = { title: 'Privacy policy · Pikzu' };

const SECTIONS: [string, string[]][] = [
  [
    'What we collect',
    [
      'Account: name, email or phone, and your profile or shop details.',
      'Selling: your listings, videos and photos, and a pickup area. Buyers only ever see a circle of about 750 m, never your address.',
      'Buying: delivery addresses (stored encrypted), orders and payments. Card and wallet details stay with eSewa, Khalti or connectIPS; we never see your wallet PIN.',
      'Chats: messages and photos you send. Phone numbers and links are hidden automatically.',
      'Use: what you watch, save, search and skip, your rough location if you allow it, and device details needed to keep the app working.',
    ],
  ],
  [
    'How we use it',
    [
      'To run the marketplace: show listings, hold payments, arrange delivery, settle claims and pay sellers.',
      'To shape your feed: what you watch, save, search and follow decides what you see next. Quick skips push an item down; "Not interested" hides it.',
      'To keep Pikzu safe: fraud checks, moderation of listings, and handling reports.',
      'We do not sell your personal data.',
    ],
  ],
  [
    'Who we share it with',
    [
      'The other side of your order: your name, and your delivery address with the seller and courier only when needed to deliver.',
      'Payment gateways and couriers, only to process your payment or delivery.',
      'Authorities, when Nepali law requires it.',
    ],
  ],
  [
    'How long we keep it',
    [
      'Account data while your account is open. Orders, payments and staff actions are kept as records for 5 years, as the law requires. Deleted listings are removed for good after 30 days.',
    ],
  ],
  [
    'Your choices',
    [
      'You can edit your profile, turn off location, mute or delete chats, and ask us for a copy of your data or to delete your account through the help desk.',
    ],
  ],
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      current="/privacy"
      title="Privacy policy"
      summary="What we collect, why, who sees it, and the choices you have. We never sell your data and never show your address."
      updated="17 November 2026"
      sections={SECTIONS.map(([title, paragraphs]) => ({ title, paragraphs }))}
    />
  );
}
