'use client';

import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { BANNER_SPECS, BannerCropper } from '@/components/banner-cropper';
import { Alert, Button } from '@/components/kit';
import { errorMessage } from '@/lib/api';
import { uploadBanner } from '@/lib/upload';

/**
 * Pick → crop to the placement's exact ratio → upload (admin `banner` signature). Used by banners
 * and announcements. `onCropping` lets a form give the cropper more room while it's open.
 */
export function ImageField({
  placement,
  value,
  onChange,
  removable = false,
  onCropping,
}: {
  placement: string;
  value: string;
  onChange(url: string): void;
  removable?: boolean;
  onCropping?(on: boolean): void;
}) {
  const [crop, setCropState] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const spec = BANNER_SPECS[placement] ?? BANNER_SPECS.explore!;
  const setCrop = (f: File | null) => {
    setCropState(f);
    onCropping?.(Boolean(f));
  };

  return (
    <div className="space-y-2">
      {crop ? (
        <BannerCropper
          file={crop}
          placement={placement}
          busy={uploading}
          onCancel={() => setCrop(null)}
          onDone={async (f) => {
            setUploading(true);
            setError(null);
            try {
              onChange(await uploadBanner(f));
              setCrop(null);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setUploading(false);
            }
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {value ? (
            <img
              src={value}
              alt="Chosen image"
              className="h-20 rounded-control border border-border object-cover"
              style={{ aspectRatio: `${spec.w} / ${spec.h}` }}
            />
          ) : (
            <span
              className="flex h-20 items-center justify-center rounded-control border border-dashed border-border-strong text-muted-foreground"
              style={{ aspectRatio: `${spec.w} / ${spec.h}` }}
            >
              <ImagePlus className="size-5" aria-hidden />
            </span>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => picker.current?.click()}>
              {value ? 'Replace image' : 'Choose image'}
            </Button>
            {removable && value && (
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => onChange('')}>
                Remove
              </Button>
            )}
          </div>
          <span className="basis-full text-xs text-muted-foreground">
            Cropped to {spec.ratio} and saved at {spec.w} × {spec.h} px, exactly what people see.
          </span>
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setCrop(f);
          e.target.value = '';
        }}
      />
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
