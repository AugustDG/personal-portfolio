'use client';

import type { ImageLoaderProps } from 'next/image';

// CMS media paths, either plain (`/files/<key>`) or already wrapped in a Cloudflare transform.
const TRANSFORMED = /^\/cdn-cgi\/image\/([^/]+)(\/files\/.+)$/;
const PLAIN = /^\/files\/.+$/;

/**
 * next/image loader that resizes CMS media at the edge with Cloudflare Image Transformations,
 * so each srcset width is a single cached transform. Other images are returned unchanged.
 */
export default function cloudflareLoader({ src, width, quality }: ImageLoaderProps): string {
  let url: URL;

  try {
    url = new URL(src);
  } catch {
    return src;
  }

  let path = url.pathname;
  let presetQuality: number | undefined;

  const transformed = TRANSFORMED.exec(path);

  if (transformed) {
    path = transformed[2];
    const q = /(?:^|,)quality=(\d+)/.exec(transformed[1]);
    presetQuality = q ? Number(q[1]) : undefined;
  } else if (!PLAIN.test(path)) {
    return src;
  }

  const options = [
    `width=${width}`,
    `quality=${quality ?? presetQuality ?? 75}`,
    'format=auto',
    'fit=scale-down',
  ].join(',');

  return `${url.origin}/cdn-cgi/image/${options}${path}`;
}
