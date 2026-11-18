import type { Metadata } from 'next';
import { LegalDocument } from '@/components/legal-document';

export const metadata: Metadata = { title: 'Terms of use · Pikzu' };

const SECTIONS: [string, string[]][] = [
  [
    'Who we are',
    [
      'Pikzu is a marketplace in Nepal where people and shops sell items shown in a real video or photos. Pikzu is not the seller of items listed by others; each sale is between the buyer and the seller.',
      'Our company details and grievance officer are listed on the About Pikzu page.',
    ],
  ],
  [
    'Your account',
    [
      'Use your real name and a phone or email you control. Keep your sign-in private; you are responsible for what happens on your account.',
      'You must be at least 16 to use Pikzu, and 18 to sell or to pay.',
    ],
  ],
  [
    'Selling',
    [
      'List only items you own or are allowed to sell, in the condition shown. The video and photos must be of the actual item, recorded by you.',
      'Prohibited: counterfeits, stolen goods, weapons, drugs, medicines, adult content, live animals, government documents and anything illegal in Nepal. We remove such listings and may suspend accounts.',
      'Deals and promo codes must be real: a sale price must be lower than the price you normally ask.',
      'Paid boosts and ads are reviewed before they run. A rejected ad is refunded.',
    ],
  ],
  [
    'Buying and Pikzu Protection',
    [
      'When you pay online, we hold the money until you confirm the item, or until the claim window after delivery ends. If the item does not arrive or does not match its video, open a claim before the window ends and we refund you after review.',
      'The buyer protection fee and delivery fee are shown before you pay; nothing is added later.',
      'Cash on delivery is available on eligible orders. Repeatedly refusing deliveries can pause cash on delivery for your account.',
    ],
  ],
  [
    'Paying outside Pikzu',
    [
      'Pay inside Pikzu to stay protected. We hide phone numbers and links in chat for your safety. Payments made outside Pikzu are not covered.',
    ],
  ],
  [
    'Content and conduct',
    [
      'Be respectful in chat. Harassment, scams and spam lead to removal and account suspension. You can report or block anyone from a chat.',
      'You keep ownership of what you upload and give Pikzu a licence to show it in the app, on the web and in promotion of your listing.',
    ],
  ],
  [
    'Changes and contact',
    [
      'We may update these terms; we will tell you in the app before important changes apply.',
      'Questions or complaints: use the help desk. We respond within 15 days.',
    ],
  ],
];

export default function TermsPage() {
  return (
    <LegalDocument
      current="/terms"
      title="Terms of use"
      summary="The rules for buying and selling on Pikzu, in plain words: what you can sell, how Pikzu Protection works, and what we expect from everyone."
      updated="17 November 2026"
      sections={SECTIONS.map(([title, paragraphs]) => ({ title, paragraphs }))}
    />
  );
}
