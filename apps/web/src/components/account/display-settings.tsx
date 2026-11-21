'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePlayback } from '@/app/providers';
import { api } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import { disablePush, enablePush, pushEnabled, pushState, type PushState } from '@/lib/push';
import { clearViewed } from '@/lib/recently-viewed';
import { useTheme, type ThemeMode } from '@/lib/theme';
import { Button, Card, Page, Switch, useToast } from '../ui';
import { InterestPicker } from '../onboarding/interest-picker';

/** Account → Display (§6.14): theme, data saver, HD, hover previews, interests, local data. */
export function DisplaySettings() {
  const { mode, setMode } = useTheme();
  const { dataSaver, setDataSaver, hd, setHd, hoverPreview, setHoverPreview } = usePlayback();
  const toast = useToast();
  const me = useMe();
  const qc = useQueryClient();
  const interests = useQuery({
    queryKey: ['interests'],
    queryFn: () => api<{ categories: string[] }>('/me/interests'),
    enabled: Boolean(me.data),
  });
  const options: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: 'system', label: 'System', icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];
  return (
    <Page title="Display & preferences">
      <Card className="space-y-4">
        <h2 className="text-title-l">Theme</h2>
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2.5">
          {options.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={clsx(
                'press flex flex-col items-center gap-2 rounded-card border-2 p-4',
                mode === value ? 'border-accent bg-accent/10' : 'border-border bg-surface-2',
              )}
            >
              <Icon size={22} aria-hidden />
              <span className="text-title-s">{label}</span>
            </button>
          ))}
        </div>
        <p className="text-body-s text-muted">The feed and videos always stay dark, like the app.</p>
      </Card>

      <Card className="divide-y divide-border">
        <Switch
          label="Data saver"
          description="Lower-quality video, no preloading."
          checked={dataSaver}
          onChange={setDataSaver}
        />
        <Switch
          label="HD video"
          description="Sharper clips on Wi-Fi; uses more data."
          checked={hd}
          onChange={setHd}
        />
        <Switch
          label="Play previews on hover"
          description="Desktop only. Off automatically with data saver or reduced motion."
          checked={hoverPreview}
          onChange={setHoverPreview}
        />
      </Card>

      {me.data && <PushSetting />}

      {me.data && (
        <Card className="space-y-3">
          <h2 className="text-title-l">Interests</h2>
          <p className="text-body-s text-muted">Shapes your For you feed.</p>
          <InterestPicker
            initial={interests.data?.categories ?? []}
            onSaved={() => {
              void qc.invalidateQueries({ queryKey: ['interests'] });
              void qc.invalidateQueries({ queryKey: ['feed'] });
              toast({ message: 'Interests saved', tone: 'success' });
            }}
            inline
          />
        </Card>
      )}

      <Card className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-title-m">Recently viewed</h2>
          <p className="text-body-s text-muted">Stored only on this device.</p>
        </div>
        <Button
          variant="tonal"
          onClick={() => {
            clearViewed();
            toast({ message: 'Cleared' });
          }}
        >
          Clear
        </Button>
      </Card>
    </Page>
  );
}

/** Browser push on/off for this device (§6.15). Explains when the browser blocks it. */
function PushSetting() {
  const toast = useToast();
  const [state, setState] = useState<PushState>('unsupported');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setState(pushState());
    setOn(pushEnabled());
  }, []);
  const description =
    state === 'unsupported'
      ? 'This browser can’t show notifications from Pikzu.'
      : state === 'denied'
        ? 'Blocked in your browser. Allow notifications for this site in the address bar, then come back.'
        : 'Orders, replies and offers on this device, even when Pikzu is closed.';
  return (
    <Card>
      <Switch
        label="Push notifications"
        description={description}
        checked={on}
        disabled={busy || state === 'unsupported' || state === 'denied'}
        onChange={async (next) => {
          setBusy(true);
          try {
            if (next) {
              const result = await enablePush();
              setState(result);
              setOn(result === 'granted');
              if (result === 'granted') toast({ message: 'Notifications are on', tone: 'success' });
            } else {
              await disablePush();
              setOn(false);
              toast({ message: 'Notifications are off on this device' });
            }
          } catch {
            toast({ message: 'Couldn’t change notifications. Try again later.', tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}
