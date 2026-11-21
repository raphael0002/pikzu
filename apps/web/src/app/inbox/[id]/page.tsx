import { ItemContext, ThreadView } from '@/components/chat/thread-view';

export const metadata = { title: 'Chat' };

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="flex h-full w-full min-w-0">
      <div className="min-w-0 flex-1">
        <ThreadView id={id} />
      </div>
      <ItemContext id={id} />
    </div>
  );
}
