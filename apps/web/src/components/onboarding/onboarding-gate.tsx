'use client';

import { ArrowDown, Hand, Heart, Keyboard, MousePointerClick } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMedia } from '@/lib/hooks';
import { Button, Sheet } from '../ui';
import { InterestPicker, ONBOARDED_KEY } from './interest-picker';

const COACH_KEY = 'pz:coach';

/**
 * First visit on the feed (§6.16): the interest picker (sheet on phones, dialog on desktop),
 * then 3 skippable coach marks, each shown once.
 */
export function OnboardingGate() {
  const desktop = useMedia('(min-width: 1024px)');
  const [stage, setStage] = useState<'none' | 'interests' | 'coach'>('none');
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!localStorage.getItem(ONBOARDED_KEY)) setStage('interests');
    else if (!localStorage.getItem(COACH_KEY)) setStage('coach');
  }, []);
  const finishInterests = () => {
    localStorage.setItem(ONBOARDED_KEY, '1');
    setStage(localStorage.getItem(COACH_KEY) ? 'none' : 'coach');
  };
  const done = () => {
    localStorage.setItem(COACH_KEY, '1');
    setStage('none');
  };
  const tips = desktop
    ? [
        { icon: Keyboard, title: 'Browse with ↑ and ↓', body: 'Or scroll. J and K work too.' },
        { icon: Heart, title: 'Press L to save', body: 'Saved items live in Saved, and sellers notice.' },
        {
          icon: MousePointerClick,
          title: 'Press ? for shortcuts',
          body: 'Space pauses, M mutes, B buys, S shares.',
        },
      ]
    : [
        {
          icon: ArrowDown,
          title: 'Swipe up for the next clip',
          body: 'Every item has a real video from the seller.',
        },
        { icon: Heart, title: 'Double-tap to save', body: 'Saved items live in Saved.' },
        { icon: Hand, title: 'Press and hold for options', body: 'Speed, share, or “Not interested”.' },
      ];
  const tip = tips[step]!;
  const Icon = tip.icon;
  return (
    <>
      <Sheet
        open={stage === 'interests'}
        onClose={finishInterests}
        title="What are you into?"
        description="Pick a few and your feed starts there. You can change this any time."
        size="lg"
      >
        <InterestPicker onSaved={finishInterests} onSkip={finishInterests} />
      </Sheet>
      {stage === 'coach' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-end justify-center p-4 pb-[calc(110px+env(safe-area-inset-bottom))] lg:items-center lg:pb-4">
          <div
            role="dialog"
            aria-label="Tips"
            className="glass pointer-events-auto w-full max-w-sm animate-scale-in rounded-card p-5 text-white shadow-e3"
          >
            <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-accent text-accent-ink">
              <Icon size={22} aria-hidden />
            </span>
            <p className="text-title-l">{tip.title}</p>
            <p className="mt-1 text-body-m text-white/80">{tip.body}</p>
            <div className="mt-4 flex items-center justify-between">
              <span className="flex gap-1.5" aria-label={`Tip ${step + 1} of 3`}>
                {tips.map((t, i) => (
                  <span
                    key={t.title}
                    className={`h-1.5 rounded-full bg-white transition-all ${i === step ? 'w-5' : 'w-1.5 opacity-50'}`}
                  />
                ))}
              </span>
              <span className="flex gap-2">
                <Button size="sm" variant="glass" onClick={done}>
                  Skip
                </Button>
                <Button size="sm" onClick={() => (step < 2 ? setStep(step + 1) : done())}>
                  {step < 2 ? 'Next' : 'Got it'}
                </Button>
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
