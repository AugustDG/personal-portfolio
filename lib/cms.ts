export interface Project {
  id: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  featured: boolean;
  collaborators?: string[];
  // Formatted as MM/YYYY
  started_at?: string;
  // Formatted as MM/YYYY (null if ongoing)
  ended_at?: string | null;
  tools?: string[];
  tags?: string[];
  palette?: string[];
  header_image?: Image;
  header_image_url?: string;
  header_image_thumbnail_url?: string; // smaller variant for listings
  live_url?: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  body: string;
  excerpt: string;
  tags?: string[];
  header_image?: Image;
  // Formatted as HH:mm DD/MM/YYYY
  published_at?: string;
  // Formatted as HH:mm DD/MM/YYYY
  updated_at?: string;
  // Raw ISO date strings for client-side timezone conversion
  published_at_iso?: string;
  updated_at_iso?: string;
  header_image_url?: string;
  header_image_thumbnail_url?: string; // smaller variant for listings
}

export interface Image {
  id: string;
  src: string; // CMS media path, e.g. /files/<key>
  description?: string;
  src_url?: string;
  // A lower-resolution variant derived from src for thumbnails / previews
  thumbnail_url?: string;
}

export interface PhotoGallery {
  id: string;
  slug: string;
  title: string;
  description?: string;
  images: Image[];
  tags?: string[]; // optional if later added
}

export interface SiteMeta {
  id: string;
  intro: string;
  socials: { label: string; url: string }[];
  profile_image?: Image;
  profile_image_url?: string;
  profile_image_thumbnail_url?: string; // small avatar variant
}

const cmsUrl = (process.env.CMS_URL || '').replace(/\/$/, '');

interface CmsDocument<T> {
  id: string;
  data: T;
}

const REVALIDATE_SECONDS = 60;

async function fetchCollection<T>(collection: string): Promise<CmsDocument<T>[] | null> {
  if (!cmsUrl) return null;

  try {
    const res = await fetch(`${cmsUrl}/api/${collection}?limit=100`, {
      next: { revalidate: REVALIDATE_SECONDS },
    });

    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);

    return (await res.json()).data as CmsDocument<T>[];
  } catch (e) {
    if (process.env.NODE_ENV === 'development') {
      console.warn(`CMS request for ${collection} failed`, e);
    }

    return null;
  }
}

/**
 * Builds an absolute URL for a CMS media path (`/files/<key>`). With params, the image is
 * resized through Cloudflare Image Transformations on the CMS domain.
 */
function expandAsset(
  path?: string,
  params?: { width: number; quality: number },
): string | undefined {
  if (!path) return undefined;

  if (path.startsWith('http://') || path.startsWith('https://')) return path;

  if (!cmsUrl) return undefined;
  const normalized = path.startsWith('/') ? path : `/${path}`;

  if (!params) return `${cmsUrl}${normalized}`;

  return `${cmsUrl}/cdn-cgi/image/width=${params.width},quality=${params.quality},format=auto${normalized}`;
}

/** Markdown bodies reference media by CMS-relative path; make those links absolute. */
function absolutizeMedia(markdown?: string): string {
  if (!markdown) return '';

  return markdown.replace(/(^|[("'\s=])\/files\//g, `$1${cmsUrl}/files/`);
}

function toImage(path?: string, description?: string): Image | undefined {
  if (!path) return undefined;

  return { id: path, src: path, description };
}

const byDateDesc =
  <T>(pick: (item: T) => string | null | undefined) =>
  (a: T, b: T) =>
    new Date(pick(b) || 0).getTime() - new Date(pick(a) || 0).getTime();

interface ProjectData {
  slug: string;
  title: string;
  description: string;
  body?: string;
  featured?: boolean;
  collaborators?: string[];
  started_at?: string;
  ended_at?: string;
  tools?: string[];
  tags?: string[];
  header_image?: string;
  live_url?: string;
}

export async function getProjects(): Promise<Project[]> {
  const docs = (await fetchCollection<ProjectData>('projects')) || [];

  const formatMonthYear = (value?: string | null) => {
    if (!value) return undefined;
    const d = new Date(value);

    if (isNaN(d.getTime())) return undefined;
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = d.getUTCFullYear();

    return `${mm}/${yyyy}`;
  };

  return docs
    .map((d) => d.data && { ...d.data, id: d.id })
    .filter(Boolean)
    .sort(byDateDesc((p) => p.started_at))
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      body: absolutizeMedia(p.body),
      featured: !!p.featured,
      collaborators: p.collaborators,
      tools: p.tools,
      tags: p.tags,
      live_url: p.live_url || undefined,
      started_at: formatMonthYear(p.started_at),
      ended_at: p.ended_at ? formatMonthYear(p.ended_at) : null,
      header_image: toImage(p.header_image),
      header_image_url: expandAsset(p.header_image, { width: 1600, quality: 85 }),
      header_image_thumbnail_url: expandAsset(p.header_image, { width: 640, quality: 70 }),
    }));
}

export async function getProject(slug: string): Promise<Project | null> {
  return (await getProjects()).find((p) => p.slug === slug) || null; // reuse formatting logic
}

interface BlogData {
  slug: string;
  title: string;
  body: string;
  excerpt: string;
  tags?: string[];
  header_image?: string;
  published_at?: string;
  edited_at?: string;
}

export async function getBlogs(): Promise<BlogPost[]> {
  const docs = (await fetchCollection<BlogData>('blog')) || [];

  const formatDateTime = (value?: string | null) => {
    if (!value) return undefined;
    const d = new Date(value);

    if (isNaN(d.getTime())) return undefined;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();

    return `${hh}:${mm} ${day}/${mon}/${yyyy}`;
  };

  return docs
    .map((d) => d.data && { ...d.data, id: d.id })
    .filter(Boolean)
    .sort(byDateDesc((b) => b.published_at))
    .map((b) => ({
      id: b.id,
      slug: b.slug,
      title: b.title,
      body: absolutizeMedia(b.body),
      excerpt: b.excerpt,
      tags: b.tags,
      header_image: toImage(b.header_image),
      published_at: formatDateTime(b.published_at),
      updated_at: formatDateTime(b.edited_at),
      published_at_iso: b.published_at,
      updated_at_iso: b.edited_at,
      header_image_url: expandAsset(b.header_image, { width: 1600, quality: 85 }),
      header_image_thumbnail_url: expandAsset(b.header_image, { width: 640, quality: 70 }),
    }));
}

export async function getBlog(slug: string): Promise<BlogPost | null> {
  return (await getBlogs()).find((b) => b.slug === slug) || null; // reuse formatting logic
}

interface GalleryData {
  slug: string;
  title: string;
  description?: string;
  tags?: string[];
  images?: { image?: string; description?: string }[];
  edited_at?: string;
}

export async function getPhotoGalleries(): Promise<PhotoGallery[]> {
  const docs = await fetchCollection<GalleryData>('galleries');

  if (!docs) return [];

  return docs
    .map((d) => d.data && { ...d.data, id: d.id })
    .filter(Boolean)
    .sort(byDateDesc((g) => g.edited_at))
    .map((g) => ({
      id: g.id,
      slug: g.slug,
      title: g.title,
      description: g.description,
      images: (g.images || [])
        .filter((img) => img.image)
        .map((img) => ({
          id: img.image!,
          src: img.image!,
          src_url: expandAsset(img.image, { width: 3000, quality: 90 }),
          thumbnail_url: expandAsset(img.image, { width: 750, quality: 80 }),
          description: img.description,
        })),
      tags: g.tags || [],
    }));
}

export async function getPhotoGallery(slug: string): Promise<PhotoGallery | null> {
  return (await getPhotoGalleries()).find((g) => g.slug === slug) || null; // reuse formatting logic
}

interface SiteMetaData {
  intro?: string;
  socials?: { label: string; url: string }[];
  profile_image?: string;
}

export async function getSiteMeta(): Promise<SiteMeta | null> {
  const docs = await fetchCollection<SiteMetaData>('site-meta');
  const record = docs?.[0];

  if (!record?.data) return null;

  const site = record.data;

  return {
    id: record.id,
    intro: absolutizeMedia(site.intro),
    socials: (site.socials || []).map((s) => ({ label: s.label, url: s.url })),
    profile_image: toImage(site.profile_image),
    profile_image_url: expandAsset(site.profile_image, { width: 320, quality: 85 }),
    profile_image_thumbnail_url: expandAsset(site.profile_image, { width: 320, quality: 85 }),
  };
}
