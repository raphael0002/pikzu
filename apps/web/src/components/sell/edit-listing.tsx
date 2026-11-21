'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Info } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import { DESCRIPTION_MAX, TITLE_MAX, salePrice, type DiscountMode } from '@/lib/sell';
import type { Category, ListingCard } from '@/lib/types';
import {
  Alert,
  Button,
  EmptyState,
  Field,
  FormSkeleton,
  SegmentedTabs,
  Switch,
  TextArea,
  useToast,
} from '../ui';
import { CategoryForm, missingSpecs } from './category-form';
import { PhotoGrid, type PhotoItem } from './media-pickers';
import { Hashtags } from './sell-flow';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Edit listing (§6.12): prefilled, sends only the changed fields (PATCH), needs at least one
 * photo when there is no video, and warns that text changes may need a quick review.
 */
export function EditListing({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const listing = useQuery({ queryKey: ['listing', id], queryFn: () => api<ListingCard>(`/listings/${id}`) });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });
  const l = listing.data;
  const [title, setTitle] = useState('');
  const [rupees, setRupees] = useState('');
  const [description, setDescription] = useState('');
  const [specs, setSpecs] = useState<Record<string, unknown>>({});
  const [discount, setDiscount] = useState<DiscountMode>('none');
  const [discountValue, setDiscountValue] = useState('');
  const [negotiable, setNegotiable] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!l) return;
    setTitle(l.title);
    setRupees(String(l.pricePaisa / 100));
    setDescription(l.description);
    setSpecs(l.specs);
    const sale =
      (l as ListingCard & { deal?: { salePricePaisa: number | null } }).deal?.salePricePaisa ??
      l.salePricePaisa;
    if (sale) {
      setDiscount('rupees');
      setDiscountValue(String((l.pricePaisa - sale) / 100));
    }
    setNegotiable(Boolean(l.negotiable));
    setTags(l.hashtags ?? []);
    setPhotos((l.images ?? []).map((url) => ({ key: url, url, preview: url, state: 'done' })));
  }, [l]);

  const category = categories.data?.find((c) => c.slug === l?.categorySlug);
  const price = Math.round(Number(rupees || 0) * 100);
  const sale = salePrice(price, discount, Number(discountValue || 0));
  const images = photos.filter((p) => p.url).map((p) => p.url!);

  const save = useMutation({
    mutationFn: () => {
      const patch: Record<string, unknown> = {};
      if (title.trim() !== l!.title) patch.title = title.trim();
      if (description.trim() !== l!.description) patch.description = description.trim();
      if (price !== l!.pricePaisa) patch.pricePaisa = price;
      if (!same(specs, l!.specs))
        patch.specs = Object.fromEntries(
          Object.entries(specs).filter(([, v]) => v !== undefined && v !== ''),
        );
      if (!same(images, l!.images ?? [])) patch.images = images;
      if (negotiable !== Boolean(l!.negotiable)) patch.negotiable = negotiable;
      if (!same(tags, l!.hashtags ?? [])) patch.hashtags = tags;
      const before = l!.salePricePaisa ?? null;
      if (sale !== before) patch.salePricePaisa = sale;
      if (!Object.keys(patch).length) return Promise.resolve(null);
      return api(`/listings/${id}`, { method: 'PATCH', json: patch });
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['listing', id] });
      void qc.invalidateQueries({ queryKey: ['shop'] });
      toast({ message: res === null ? 'Nothing changed' : 'Saved', tone: 'success' });
      if (res !== null && l) router.push(listingHref(l));
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  if (listing.isPending || categories.isPending)
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <FormSkeleton fields={6} />
      </div>
    );
  if (!l || !l.seller.mine)
    return (
      <EmptyState title="You can’t edit this listing" body="Only the shop that listed it can make changes." />
    );

  const problems = [
    title.trim().length < 3 && 'title',
    price < 100 && 'price',
    discount !== 'none' && sale === null && 'discount',
    !l.media && images.length === 0 && 'photos',
    category && missingSpecs(category, specs).length > 0 && 'specs',
  ].filter(Boolean);
  const busy = photos.some((p) => p.state === 'uploading');

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 pb-32 pt-5 sm:px-6 lg:pb-16 lg:pt-8">
      <header className="space-y-2">
        <Link
          href={listingHref(l)}
          className="press inline-flex h-10 items-center gap-1.5 rounded-full pr-3 text-title-s text-muted hover:text-text"
        >
          <ArrowLeft size={18} aria-hidden /> Back to the item
        </Link>
        <h1 className="text-headline-l">Edit listing</h1>
        <p className="flex items-start gap-2 text-body-m text-muted">
          <Info size={17} className="mt-0.5 shrink-0" aria-hidden /> Text changes may need a quick review
          before they show.
        </p>
      </header>

      <section className="space-y-4">
        <Field
          label="Title"
          value={title}
          maxLength={TITLE_MAX}
          trailing={`${title.length}/${TITLE_MAX}`}
          onChange={(e) => setTitle(e.target.value)}
          error={tried && title.trim().length < 3 ? 'Give it a title (3+ characters)' : undefined}
        />
        <Field
          label="Price"
          prefix="Rs"
          inputMode="numeric"
          value={rupees}
          onChange={(e) => setRupees(e.target.value.replace(/\D/g, '').slice(0, 9))}
          error={tried && price < 100 ? 'Set a price' : undefined}
        />
        <TextArea
          label="Description"
          value={description}
          maxLength={DESCRIPTION_MAX}
          trailing={`${description.length}/${DESCRIPTION_MAX}`}
          onChange={(e) => setDescription(e.target.value)}
        />
      </section>

      {category && (
        <section className="space-y-4">
          <h2 className="text-title-l">Details</h2>
          <CategoryForm category={category} value={specs} onChange={setSpecs} showErrors={tried} />
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-title-l">Price options</h2>
        <SegmentedTabs<DiscountMode>
          label="Discount"
          value={discount}
          onChange={(d) => {
            setDiscount(d);
            setDiscountValue('');
          }}
          items={[
            { value: 'none', label: 'No discount' },
            { value: 'percent', label: '% off' },
            { value: 'rupees', label: 'Rs off' },
          ]}
        />
        {discount !== 'none' && (
          <Field
            label={discount === 'percent' ? 'Discount (1–90%)' : 'Discount in rupees'}
            inputMode="numeric"
            prefix={discount === 'rupees' ? 'Rs' : undefined}
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value.replace(/\D/g, '').slice(0, 7))}
            hint={sale !== null ? `Buyers pay ${formatNpr(sale)}` : undefined}
            error={tried && sale === null ? 'Enter a discount below the price' : undefined}
          />
        )}
        <div className="rounded-md bg-surface-2 px-4">
          <Switch label="Open to offers" checked={negotiable} onChange={setNegotiable} />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-title-l">Hashtags</h2>
        <Hashtags tags={tags} onChange={setTags} title={title} category={l.categorySlug} />
      </section>

      <section className="space-y-4">
        <h2 className="text-title-l">Photos</h2>
        <PhotoGrid items={photos} onChange={setPhotos} />
        {!l.media && tried && images.length === 0 && (
          <Alert tone="error">Add at least one photo; this listing has no video.</Alert>
        )}
      </section>

      <div className="acrylic fixed inset-x-0 bottom-0 z-30 border-t border-border px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <Button
          size="lg"
          className="w-full"
          disabled={busy}
          loading={save.isPending}
          onClick={() => {
            setTried(true);
            if (!problems.length) save.mutate();
          }}
        >
          {busy ? 'Waiting for photos…' : 'Save changes'}
        </Button>
      </div>
    </div>
  );
}
