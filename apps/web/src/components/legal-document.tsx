import Link from 'next/link';
import type { ReactNode } from 'react';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

const DOCS = [
  { href: '/terms', label: 'Terms of use' },
  { href: '/privacy', label: 'Privacy policy' },
  { href: '/about', label: 'About Pikzu' },
  { href: '/help', label: 'Help desk' },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Legal pages: a tab row between the documents, a title with the date, a contents list
 * (sticky beside the text on wide screens, a collapsible "On this page" on phones) and
 * numbered sections with anchors, at a comfortable reading width.
 */
export function LegalDocument({
  current,
  title,
  summary,
  updated,
  sections,
  children,
}: {
  current: string;
  title: string;
  summary: string;
  updated: string;
  sections: LegalSection[];
  children?: ReactNode;
}) {
  const toc = (
    <ol className="space-y-1 text-sm">
      {sections.map((s, i) => (
        <li key={s.title}>
          <a
            href={`#${slug(s.title)}`}
            className="flex gap-2 rounded-lg px-2 py-1.5 text-muted hover:bg-surface hover:text-text"
          >
            <span className="w-5 shrink-0 tabular-nums">{i + 1}.</span>
            {s.title}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <nav aria-label="Legal documents" className="scrollbar-none -mx-4 mb-6 flex gap-2 overflow-x-auto px-4">
        {DOCS.map((d) => (
          <Link
            key={d.href}
            href={d.href}
            aria-current={d.href === current ? 'page' : undefined}
            className={`tap shrink-0 rounded-full px-4 text-sm ${d.href === current ? 'bg-text text-bg' : 'bg-surface text-muted hover:text-text'}`}
          >
            {d.label}
          </Link>
        ))}
      </nav>

      <header className="mb-8 max-w-2xl space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="leading-relaxed text-muted">{summary}</p>
        <p className="text-xs text-muted">Last updated {updated}</p>
      </header>

      {sections.length > 0 && (
        <details className="mb-6 rounded-card bg-surface p-4 lg:hidden">
          <summary className="cursor-pointer text-sm font-medium">On this page</summary>
          <div className="mt-2">{toc}</div>
        </details>
      )}

      <div className={sections.length > 0 ? 'grid gap-10 lg:grid-cols-[220px_1fr]' : ''}>
        <aside className={sections.length > 0 ? 'hidden lg:block' : 'hidden'}>
          <div className="sticky top-6 space-y-2">
            <p className="px-2 text-xs font-semibold uppercase tracking-wide text-muted">On this page</p>
            {toc}
          </div>
        </aside>
        <article className="max-w-2xl space-y-10">
          {sections.map((s, i) => (
            <section key={s.title} id={slug(s.title)} className="scroll-mt-6 space-y-3">
              <h2 className="text-xl font-semibold">
                <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                {s.title}
              </h2>
              {s.paragraphs.map((p) => (
                <p key={p.slice(0, 48)} className="leading-relaxed text-text/90">
                  {p}
                </p>
              ))}
            </section>
          ))}
          {children}
          <p className="border-t border-border pt-6 text-sm text-muted">
            Questions? Ask us at the{' '}
            <Link className="underline" href="/help">
              help desk
            </Link>
            . Formal complaints are answered within 15 days.
          </p>
        </article>
      </div>
    </div>
  );
}
