/** next/image loader: Cloudinary gets f_auto (AVIF/WebP), q_auto and the requested width. */
export default function imageLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}) {
  if (!isCloudinary(src)) return src;
  return src.replace('/upload/', `/upload/f_auto,q_${quality ?? 'auto'},w_${width},c_limit/`);
}

export const isCloudinary = (src: string) => src.includes('res.cloudinary.com/') && src.includes('/upload/');
