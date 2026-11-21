import clsx from 'clsx';
import { Banknote, Landmark } from 'lucide-react';
import Image from 'next/image';

/** Payment marks on a white tile (PaymentLogo.kt): official eSewa/Khalti marks, icons otherwise. */
export function PaymentLogo({
  method,
  size = 44,
  className,
}: {
  method: string;
  size?: number;
  className?: string;
}) {
  const box = 'flex shrink-0 items-center justify-center overflow-hidden border border-black/6';
  const style = { width: size, height: size, borderRadius: size * 0.3 };
  if (method === 'esewa' || method === 'khalti')
    return (
      <span className={clsx(box, 'bg-white', className)} style={style}>
        <Image
          src={`/pay/${method}.png`}
          alt={method === 'esewa' ? 'eSewa' : 'Khalti'}
          width={size}
          height={size}
          unoptimized
          className="h-full w-full object-contain p-[12%]"
        />
      </span>
    );
  if (method === 'bank' || method === 'connectips')
    return (
      <span className={clsx(box, 'bg-white text-violet', className)} style={style}>
        <Landmark size={size * 0.5} aria-label="Bank" />
      </span>
    );
  return (
    <span className={clsx(box, 'bg-accent text-accent-ink', className)} style={style}>
      <Banknote size={size * 0.55} aria-label="Cash on delivery" />
    </span>
  );
}
