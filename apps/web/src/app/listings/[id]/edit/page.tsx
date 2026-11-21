import { EditListing } from '@/components/sell/edit-listing';

export const metadata = { title: 'Edit listing' };

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditListing id={id} />;
}
