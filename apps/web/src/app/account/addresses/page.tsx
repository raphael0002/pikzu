import { AddressBook } from '@/components/address-book';
import { Page } from '@/components/ui';

export const metadata = { title: 'Addresses' };

export default function AddressesPage() {
  return (
    <Page title="Addresses" subtitle="Where your orders are delivered.">
      <AddressBook manage />
    </Page>
  );
}
