'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, FlaskConical, Megaphone, Plus, ShieldAlert, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { TabBar, useTableParams } from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  Skeleton,
  Switch,
  Textarea,
} from '@/components/kit';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { FormActions } from '../form-rows';

interface Settings {
  'payments.esewa': boolean;
  'payments.khalti': boolean;
  'payments.connectips': boolean;
  'payments.cod': boolean;
  signups: boolean;
  selling: boolean;
  offers: boolean;
  promos: boolean;
  boosts: boolean;
  notice: string;
}
type Toggle = Exclude<keyof Settings, 'notice'>;
interface Response {
  settings: Settings;
  configured: { esewa: boolean; khalti: boolean; connectips: boolean };
}
interface Experiment {
  key: string;
  description: string;
  arms: { name: string; weight: number }[];
  active: boolean;
  createdAt: string;
}
interface ArmResult {
  arm: string;
  views: number;
  skips: number;
  completionRate: number;
  skipRate: number;
}

const MARKETPLACE: { key: Toggle; label: string; body: string; risky?: boolean }[] = [
  {
    key: 'signups',
    label: 'New sign-ups',
    body: 'New accounts (email and Google). Existing users can always sign in.',
    risky: true,
  },
  {
    key: 'selling',
    label: 'Listing new items',
    body: 'Sellers can publish new listings. Live listings stay up.',
    risky: true,
  },
  { key: 'offers', label: 'Offers', body: 'Buyers can make offers and bundle offers in chat.' },
  { key: 'promos', label: 'Promo codes', body: 'Buyers can apply promo codes at checkout.' },
  { key: 'boosts', label: 'Boosts', body: 'Sellers can buy boosts (sponsored placement).' },
];
const PAYMENTS: { key: Toggle; label: string; body: string }[] = [
  { key: 'payments.esewa', label: 'eSewa', body: 'Wallet checkout and boost purchases with eSewa.' },
  { key: 'payments.khalti', label: 'Khalti', body: 'Wallet checkout and boost purchases with Khalti.' },
  { key: 'payments.connectips', label: 'connectIPS', body: 'Bank transfer checkout.' },
  { key: 'payments.cod', label: 'Cash on delivery', body: 'Buyers pay the courier after checking the item.' },
];

const TABS = [
  { value: 'marketplace', label: 'Marketplace' },
  { value: 'payments', label: 'Payments' },
  { value: 'experiments', label: 'Experiments' },
  { value: 'advanced', label: 'Advanced' },
];

/** Platform settings, grouped: everyday switches first, payments, experiments, then advanced. */
export default function SettingsPage() {
  const { params, set } = useTableParams({ tab: 'marketplace' });
  const client = useQueryClient();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<Response>('/admin/settings') });
  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) =>
      api<Response>('/admin/settings', { method: 'PATCH', json: patch }),
    meta: { success: 'Saved. Live everywhere within about 10 seconds.' },
    onSuccess: (data) => client.setQueryData(['admin-settings'], data),
  });
  const s = q.data?.settings;

  const flip = async (key: Toggle, label: string, next: boolean, risky?: boolean) => {
    if (!next && risky) {
      const ok = await confirm({
        title: `Turn off ${label.toLowerCase()}?`,
        body: 'This affects every user on web and Android right away.',
        confirmLabel: 'Turn off',
        danger: true,
      });
      if (!ok) return;
    }
    save.mutate({ [key]: next });
  };

  const notConfigured = (key: Toggle) => {
    const g = key.startsWith('payments.') ? key.slice(9) : null;
    return (
      g !== null &&
      g !== 'cod' &&
      q.data !== undefined &&
      !q.data.configured[g as 'esewa' | 'khalti' | 'connectips']
    );
  };

  const toggles = (items: { key: Toggle; label: string; body: string; risky?: boolean }[]) => (
    <div className="divide-y divide-border">
      {items.map((item) => (
        <div key={item.key} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {item.label}
              {s && <Badge tone={s[item.key] ? 'success' : 'neutral'}>{s[item.key] ? 'On' : 'Off'}</Badge>}
              {notConfigured(item.key) && <Badge tone="warning">Not configured</Badge>}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {item.body}
              {notConfigured(item.key) && ' Add its credentials on the server to turn it on.'}
            </p>
          </div>
          {s ? (
            <Switch
              label={item.label}
              checked={Boolean(s[item.key])}
              disabled={save.isPending || (notConfigured(item.key) && !s[item.key])}
              onChange={(next) => void flip(item.key, item.label, next, item.risky)}
            />
          ) : (
            <Skeleton className="h-6 w-11 rounded-full" />
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Settings"
        description="Switch services on or off for everyone. Changes reach web and Android within about 10 seconds; every change is in the audit log."
      />
      <TabBar tabs={TABS} value={String(params.tab)} onChange={(tab) => set({ tab })} />

      {params.tab === 'marketplace' && (
        <div className="grid max-w-4xl gap-4">
          <Card
            title={<Title icon={Store}>Marketplace features</Title>}
            description="Everyday switches for buying and selling."
          >
            {toggles(MARKETPLACE)}
          </Card>
        </div>
      )}

      {params.tab === 'payments' && (
        <Card
          className="max-w-4xl"
          title={<Title icon={CreditCard}>Payment methods</Title>}
          description="Turning a wallet off hides it at checkout; orders already paid are not affected."
        >
          {toggles(PAYMENTS)}
        </Card>
      )}

      {params.tab === 'experiments' && <Experiments />}

      {params.tab === 'advanced' && (
        <div className="grid max-w-4xl gap-4">
          <Alert tone="warning">
            These switches affect the whole platform. Prefer the tabs above for everyday changes.
          </Alert>
          <Card
            title={<Title icon={ShieldAlert}>Emergency: pause checkout</Title>}
            description="Turns off every payment method at once (for a gateway incident or a fraud wave). Turn each back on in Payments."
          >
            <Button
              variant="danger"
              disabled={!s || PAYMENTS.every((p) => !s[p.key])}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Pause all checkout?',
                  body: 'Nobody can place an order until you turn a payment method back on.',
                  confirmLabel: 'Pause checkout',
                  danger: true,
                });
                if (ok)
                  save.mutate({
                    'payments.esewa': false,
                    'payments.khalti': false,
                    'payments.connectips': false,
                    'payments.cod': false,
                  });
              }}
            >
              Pause all checkout
            </Button>
          </Card>
          <LegacyNotice
            value={s?.notice}
            saving={save.isPending}
            onSave={(notice) => save.mutate({ notice })}
          />
        </div>
      )}
    </div>
  );
}

function Title({ icon: Icon, children }: { icon: typeof Store; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      {children}
    </span>
  );
}

function LegacyNotice({
  value,
  saving,
  onSave,
}: {
  value?: string;
  saving: boolean;
  onSave(v: string): void;
}) {
  const [text, setText] = useState<string | null>(null);
  const current = text ?? value ?? '';
  return (
    <Card
      title={<Title icon={Megaphone}>Legacy notice text</Title>}
      description="Only for older app builds that don't support announcements yet. New notices: Ads & announcements."
    >
      <Textarea
        value={current}
        maxLength={200}
        rows={2}
        onChange={(e) => setText(e.target.value)}
        aria-label="Legacy notice"
      />
      <p className="mt-1.5 text-xs text-muted-foreground">{current.length}/200</p>
      <FormActions className="mt-4">
        {value && (
          <Button variant="secondary" onClick={() => onSave('')} loading={saving}>
            Clear
          </Button>
        )}
        <Button onClick={() => onSave(current)} disabled={current === (value ?? '')} loading={saving}>
          Save
        </Button>
      </FormActions>
    </Card>
  );
}

function Experiments() {
  const list = useQuery({
    queryKey: ['experiments'],
    queryFn: () => api<Experiment[]>('/admin/experiments'),
  });
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const toggle = useAction<{ key: string; active: boolean }>(
    ['experiments'],
    'Experiment updated',
    ({ key, active }) => api(`/admin/experiments/${key}`, { method: 'PATCH', json: { active } }),
  );
  return (
    <Card
      title={<Title icon={FlaskConical}>A/B experiments</Title>}
      description="Viewers are split between arms by weight and stay in the same arm. Results: completion rate (higher is better), skip rate (guardrail)."
      actions={
        <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
          New experiment
        </Button>
      }
    >
      {!list.data && <Skeleton className="h-24 w-full" />}
      {list.data?.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">No experiments yet.</p>
      )}
      <div className="divide-y divide-border">
        {list.data?.map((e) => (
          <div key={e.key} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                <code className="text-primary">{e.key}</code>
              </p>
              <p className="text-sm text-muted-foreground">
                {e.description || 'No description'} ·{' '}
                {e.arms.map((a) => `${a.name} ${a.weight}%`).join(' / ')}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setOpen(e.key)}>
              Results
            </Button>
            <Switch
              label={`Run ${e.key}`}
              checked={e.active}
              onChange={(active) => toggle.mutate({ key: e.key, active })}
            />
          </div>
        ))}
      </div>
      <ExperimentResults experiment={open} onClose={() => setOpen(null)} />
      <NewExperiment open={creating} onClose={() => setCreating(false)} />
    </Card>
  );
}

function ExperimentResults({ experiment, onClose }: { experiment: string | null; onClose(): void }) {
  const r = useQuery({
    queryKey: ['experiment-results', experiment],
    queryFn: () => api<ArmResult[]>(`/admin/experiments/${experiment}/results`),
    enabled: Boolean(experiment),
    placeholderData: undefined,
  });
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  return (
    <Sheet open={Boolean(experiment)} onClose={onClose} title={`Results · ${experiment ?? ''}`}>
      {!r.data && <Skeleton className="h-32 w-full" />}
      {r.data?.length === 0 && <p className="text-sm text-muted-foreground">No events recorded yet.</p>}
      <div className="space-y-3">
        {r.data?.map((a) => (
          <div key={a.arm} className="rounded-control border border-border p-3">
            <p className="font-medium">{a.arm}</p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
              <span>
                <span className="block text-xs text-muted-foreground">Views</span>
                {a.views.toLocaleString()}
              </span>
              <span>
                <span className="block text-xs text-muted-foreground">Completion</span>
                <span className="text-protected">{pct(a.completionRate)}</span>
              </span>
              <span>
                <span className="block text-xs text-muted-foreground">Skips</span>
                {pct(a.skipRate)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function NewExperiment({ open, onClose }: { open: boolean; onClose(): void }) {
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [arms, setArms] = useState('control:50, variant:50');
  const parsed = arms
    .split(',')
    .map((p) => p.trim().split(':'))
    .map(([name, w]) => ({ name: (name ?? '').trim(), weight: Number(w) }));
  const valid =
    /^[a-z0-9_]{3,40}$/.test(key) &&
    parsed.length >= 2 &&
    parsed.length <= 5 &&
    parsed.every(
      (a) =>
        /^[a-z0-9_]{1,30}$/.test(a.name) && Number.isInteger(a.weight) && a.weight >= 0 && a.weight <= 100,
    );
  const create = useAction<void>(['experiments'], 'Experiment created', () =>
    api('/admin/experiments', { method: 'POST', json: { key, description, arms: parsed } }),
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      placement="center"
      title="New experiment"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!valid}
            loading={create.isPending}
            onClick={() => create.mutate(undefined, { onSuccess: onClose })}
          >
            Create
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Key" hint="Lowercase letters, numbers and _ (e.g. feed_freshness)">
          <Input value={key} onChange={(e) => setKey(e.target.value.toLowerCase())} />
        </Field>
        <Field label="Description">
          <Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Arms" hint="name:weight, comma separated (2–5 arms)">
          <Input value={arms} onChange={(e) => setArms(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
