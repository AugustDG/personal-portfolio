import { NextResponse } from 'next/server';
import { getPhotoGalleries } from '@/lib/cms';

export const revalidate = 60; // 1 minute

export async function GET() {
  const data = await getPhotoGalleries();

  return new NextResponse(JSON.stringify({ data }), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30',
    },
  });
}
