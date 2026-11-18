import { redirect } from 'next/navigation';

/** The old help page: everything moved to the help desk. */
export default function SupportPage() {
  redirect('/help');
}
