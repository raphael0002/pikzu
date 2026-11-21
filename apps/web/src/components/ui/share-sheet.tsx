'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, Copy, Link2, Share2, MessageCircle, MoreHorizontal, Send } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { Avatar } from './avatar';
import { Img } from './img';
import { Sheet } from './sheet';
import { useToast } from './toast';

export interface ShareContent {
  title: string;
  subtitle: string;
  /** Absolute or site-relative URL. */
  path: string;
  image?: string | null;
}

interface InboxRow {
  id: string;
  listing: { title: string; poster: string | null };
  counterpart: { name: string; handle?: string };
}

const absolute = (path: string) =>
  path.startsWith('http') ? path : `${typeof window === 'undefined' ? '' : window.location.origin}${path}`;

/**
 * Pikzu's share sheet (ShareSheet.kt): preview, Pikzu chat first (the link becomes a product
 * card in the conversation), the messengers people use in Nepal, copy link, and the system
 * share sheet where the browser has one.
 */
export function ShareSheet({
  open,
  onClose,
  content,
}: {
  open: boolean;
  onClose(): void;
  content: ShareContent;
}) {
  const [step, setStep] = useState<'targets' | 'chat'>('targets');
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const link = absolute(content.path);
  const message = `${content.title} · ${content.subtitle} on Pikzu\n${link}`;
  const enc = encodeURIComponent;

  const close = () => {
    onClose();
    setTimeout(() => setStep('targets'), 250);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast({ message: 'Link copied', tone: 'success' });
    setTimeout(() => setCopied(false), 1600);
  };
  const open_ = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Sheet open={open} onClose={close} title={step === 'chat' ? 'Send in Pikzu chat' : 'Share'} size="sm">
      {step === 'chat' ? (
        <ChatTargets message={message} onBack={() => setStep('targets')} onSent={close} />
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-photo bg-surface-2 p-2.5">
            <span className="relative size-14 shrink-0 overflow-hidden rounded-md bg-surface-3">
              {content.image && <Img src={content.image} alt="" fill sizes="56px" className="object-cover" />}
            </span>
            <span className="min-w-0">
              <span className="line-clamp-1 text-title-s">{content.title}</span>
              <span className="line-clamp-1 text-body-s text-muted">{content.subtitle}</span>
              <span className="line-clamp-1 text-body-s text-secondary">
                {link.replace(/^https?:\/\//, '')}
              </span>
            </span>
          </div>
          <ul className="stagger grid grid-cols-4 gap-y-4">
            <Target i={0} label="Pikzu chat" highlighted onClick={() => setStep('chat')}>
              <Send size={22} aria-hidden />
            </Target>
            <Target i={1} label="WhatsApp" onClick={() => open_(`https://wa.me/?text=${enc(message)}`)}>
              <MessageCircle size={22} aria-hidden />
            </Target>
            <Target i={2} label="Messenger" onClick={() => open_(`fb-messenger://share/?link=${enc(link)}`)}>
              <MessageCircle size={22} aria-hidden />
            </Target>
            <Target i={3} label="Viber" onClick={() => open_(`viber://forward?text=${enc(message)}`)}>
              <MessageCircle size={22} aria-hidden />
            </Target>
            <Target
              i={4}
              label="Telegram"
              onClick={() => open_(`https://t.me/share/url?url=${enc(link)}&text=${enc(content.title)}`)}
            >
              <Send size={22} aria-hidden />
            </Target>
            <Target
              i={5}
              label="Facebook"
              onClick={() => open_(`https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`)}
            >
              <Share2 size={22} aria-hidden />
            </Target>
            <Target i={6} label={copied ? 'Copied' : 'Copy link'} onClick={copy}>
              {copied ? <Check size={22} aria-hidden /> : <Copy size={22} aria-hidden />}
            </Target>
            {canNativeShare && (
              <Target
                i={7}
                label="More"
                onClick={() =>
                  void navigator
                    .share({ title: content.title, text: message, url: link })
                    .catch(() => undefined)
                }
              >
                <MoreHorizontal size={22} aria-hidden />
              </Target>
            )}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

function Target({
  label,
  onClick,
  children,
  highlighted = false,
  i,
}: {
  label: string;
  onClick(): void;
  children: ReactNode;
  highlighted?: boolean;
  i: number;
}) {
  return (
    <li style={{ ['--i' as string]: i }}>
      <button
        type="button"
        onClick={onClick}
        className="press group flex w-full flex-col items-center gap-1.5"
      >
        <span
          className={
            highlighted
              ? 'flex size-14 items-center justify-center rounded-full bg-accent text-accent-ink'
              : 'flex size-14 items-center justify-center rounded-full bg-surface-2 text-text group-hover:bg-surface-3'
          }
        >
          {children}
        </span>
        <span className="text-body-s">{label}</span>
      </button>
    </li>
  );
}

function ChatTargets({ message, onBack, onSent }: { message: string; onBack(): void; onSent(): void }) {
  const me = useMe();
  const toast = useToast();
  const inbox = useQuery({
    queryKey: ['inbox', 'all'],
    queryFn: () => api<InboxRow[]>('/conversations'),
    enabled: Boolean(me.data),
  });
  const send = useMutation({
    mutationFn: (id: string) =>
      api(`/conversations/${id}/messages`, {
        method: 'POST',
        json: { body: message, clientId: crypto.randomUUID() },
      }),
    onSuccess: () => {
      toast({ message: 'Sent', tone: 'success' });
      onSent();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onBack}
        className="press -ml-2 flex h-10 items-center gap-1 rounded-full px-2 text-body-m text-muted hover:text-text"
      >
        <ChevronLeft size={18} aria-hidden /> Back
      </button>
      {me.data === null ? (
        <p className="text-body-m text-muted">Sign in to send items in Pikzu chat.</p>
      ) : inbox.isPending ? (
        <p className="text-body-m text-muted">Loading your chats…</p>
      ) : !inbox.data?.length ? (
        <p className="flex items-center gap-2 text-body-m text-muted">
          <Link2 size={16} aria-hidden /> No chats yet. Copy the link instead.
        </p>
      ) : (
        <ul className="space-y-1">
          {inbox.data.slice(0, 12).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                disabled={send.isPending}
                onClick={() => send.mutate(c.id)}
                className="press flex w-full items-center gap-3 rounded-photo p-2 text-left hover:bg-surface-2"
              >
                <Avatar name={c.counterpart.handle ?? c.counterpart.name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-title-s">
                    {c.counterpart.handle ? `@${c.counterpart.handle}` : c.counterpart.name}
                  </span>
                  <span className="block truncate text-body-s text-muted">{c.listing.title}</span>
                </span>
                <Send size={18} className="text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
