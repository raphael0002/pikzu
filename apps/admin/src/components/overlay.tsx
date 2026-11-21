'use client';

import { MoreHorizontal } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import {
  Sheet as UiSheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

// Same data-side variant as shadcn's own max-w-sm, so these win the cascade.
const SIDE_WIDTH = {
  md: 'data-[side=right]:sm:max-w-[600px]',
  lg: 'data-[side=right]:sm:max-w-[760px]',
  xl: 'data-[side=right]:sm:max-w-[920px]',
} as const;
const CENTER_WIDTH = { md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' } as const;

/**
 * Record details and forms. `side` (default): shadcn Sheet from the right on tablets and
 * desktop, from the bottom on phones. `center`: shadcn Dialog. Body scrolls; footer stays put.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  placement = 'side',
  size = 'md',
}: {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  placement?: 'side' | 'center';
  size?: keyof typeof SIDE_WIDTH;
}) {
  const mobile = useIsMobile();
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  if (placement === 'center') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={cn('flex max-h-[90dvh] flex-col gap-0 p-0', CENTER_WIDTH[size])}>
          <DialogHeader className="border-b px-5 py-4 pr-12">
            <DialogTitle className="text-base">{title}</DialogTitle>
            {description ? (
              <DialogDescription asChild>
                <div>{description}</div>
              </DialogDescription>
            ) : null}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && <DialogFooter className="m-0 border-t px-5 py-3">{footer}</DialogFooter>}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <UiSheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={mobile ? 'bottom' : 'right'}
        className={cn(
          'gap-0 p-0',
          mobile ? 'max-h-[92dvh] rounded-t-2xl' : cn('data-[side=right]:w-full', SIDE_WIDTH[size]),
        )}
      >
        <SheetHeader className="gap-1.5 border-b px-6 py-5 pr-14">
          <SheetTitle className="truncate text-lg font-semibold">{title}</SheetTitle>
          {description ? (
            <SheetDescription asChild>
              <div>{description}</div>
            </SheetDescription>
          ) : null}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>
        {footer && (
          <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t bg-muted/30 px-6 py-4 pb-[max(16px,env(safe-area-inset-bottom))] *:max-sm:flex-1">
            {footer}
          </SheetFooter>
        )}
      </SheetContent>
    </UiSheet>
  );
}

/* ───────────────────────── Confirm (shadcn AlertDialog, promise based) ───────────────────────── */

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** Ask for a note (audited decisions). `required` → at least `min` (default 3) characters. */
  note?: { label: string; placeholder?: string; required?: boolean; min?: number };
}
type ConfirmResult = { note: string } | null;

const ConfirmContext = createContext<((o: ConfirmOptions) => Promise<ConfirmResult>) | null>(null);

/** `const res = await confirm({...})` → `null` when cancelled, `{ note }` when confirmed. */
export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm needs <ConfirmProvider>');
  return ctx;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve(r: ConfirmResult): void }) | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<ConfirmResult>((resolve) => {
        setNote('');
        setState({ ...o, resolve });
        setOpen(true);
      }),
    [],
  );
  const finish = (r: ConfirmResult) => {
    state?.resolve(r);
    // Resolve once: the close animation fires onOpenChange(false) again.
    setState((s) => (s ? { ...s, resolve: () => undefined } : s));
    setOpen(false);
  };
  const min = state?.note?.min ?? 3;
  const noteOk = !state?.note?.required || note.trim().length >= min;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog open={open} onOpenChange={(next) => !next && finish(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{state?.title}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>{state?.body ?? "This can't be undone automatically."}</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {state?.note && (
            <Field>
              <FieldLabel htmlFor="confirm-note">
                {state.note.label}
                {state.note.required && <span className="text-destructive">*</span>}
              </FieldLabel>
              <Textarea
                id="confirm-note"
                autoFocus
                value={note}
                maxLength={500}
                placeholder={state.note.placeholder}
                onChange={(e) => setNote(e.target.value)}
              />
              <FieldDescription>
                Saved to the audit log.
                {state.note.required && note.trim().length < min && ` At least ${min} characters.`}
              </FieldDescription>
            </Field>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={state?.danger ? 'destructive' : 'default'}
              disabled={!noteOk}
              className={state?.danger ? 'bg-destructive text-white hover:bg-destructive/90' : undefined}
              onClick={(e) => {
                e.preventDefault();
                finish({ note: note.trim() });
              }}
            >
              {state?.confirmLabel ?? 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

/* ───────────────────────── Menu (row actions, shadcn DropdownMenu) ───────────────────────── */

export interface MenuAction {
  label: string;
  onSelect(): void;
  danger?: boolean;
  disabled?: boolean;
  hidden?: boolean;
}

export function Menu({ actions, label = 'Actions' }: { actions: MenuAction[]; label?: string }) {
  const shown = actions.filter((a) => !a.hidden);
  if (!shown.length) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          className="text-muted-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44" onClick={(e) => e.stopPropagation()}>
        {shown.map((a) => (
          <DropdownMenuItem
            key={a.label}
            disabled={a.disabled}
            variant={a.danger ? 'destructive' : 'default'}
            onSelect={a.onSelect}
          >
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
