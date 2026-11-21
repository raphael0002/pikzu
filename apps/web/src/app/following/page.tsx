import { Feed } from '@/components/feed/feed';

export const metadata = { title: 'Following' };

export default function FollowingPage() {
  return <Feed tab="following" />;
}
