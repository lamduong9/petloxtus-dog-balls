import { env } from "cloudflare:workers";
import { getEmDashCollection, getEmDashEntry } from "emdash";
import type { PortableTextBlock } from "emdash";
import type { Product } from "../../emdash-env";
import seedData from "../../seed/seed.json";

export interface CatalogProduct {
  id: string;
  slug: string;
  title: string;
  category: string;
  featured: boolean;
  sortOrder: number;
  moq: string;
  specs: string[];
  shortDescription: string;
  description: PortableTextBlock[];
  primaryImage: string;
  ballImage: string;
  packagingImage: string;
  pack3Image: string;
  gallery: string[];
  swatches: [string, string];
}

export const CATEGORY_ORDER = [
  "Ultra Rubber",
  "Multipacks & OEM",
] as const;

const CONSOLIDATED_TO_ULTRA = new Set([
  "Water & Floating",
  "Sound & Glow",
  "Heavy Chewer",
]);

// Legacy multi-category pet products from the old WordPress import — hidden so the
// storefront remains 100% focused on Chopkii Dog Ball Toys even before clearing old D1 rows.
const LEGACY_CATEGORIES = new Set([
  "Wood",
  "Cat Tree",
  "Bed",
  "Clothing",
  "Metal Cage",
  "Silicone",
  "Toys",
  "Reed And Water Hyacinth",
  "Plastic",
]);

const SWATCH_MAP: Record<string, [string, string]> = {
  "ultra-fetch-ball-signature-orange-navy": ["#F26522", "#143560"],
  "ultra-fetch-ball-pastel-sky-pink": ["#AED2E8", "#F0B6C5"],
  "all-terrain-fetch-ball-volt-lime-charcoal": ["#A4E82C", "#252629"],
  "hydro-float-water-fetch-ball-aqua-coral": ["#16B5BC", "#F3674A"],
  "acoustic-whistler-fetch-ball-yellow-cobalt": ["#F6D419", "#1B55B5"],
  "max-glow-night-fetch-ball-luminescent-mint": ["#A8F7BC", "#788591"],
  "heavy-chewer-tough-ball-crimson-obsidian": ["#BE2226", "#17181A"],
  "soft-bounce-fetch-ball-lavender-sage-mint": ["#CDBAD8", "#B4D9C3"],
  "4-color-retail-value-pack-custom-pantone-oem": ["#F26522", "#16B5BC"],
};

const PACKAGING_MAP: Record<string, string> = {
  "ultra-fetch-ball-signature-orange-navy": "/assets/balls/pkg-orange-navy.webp?v=pkg4",
  "ultra-fetch-ball-pastel-sky-pink": "/assets/balls/pkg-sky-pink.webp?v=pkg4",
  "all-terrain-fetch-ball-volt-lime-charcoal": "/assets/balls/pkg-lime-charcoal.webp?v=pkg4",
  "hydro-float-water-fetch-ball-aqua-coral": "/assets/balls/pkg-aqua-coral.webp?v=pkg4",
  "acoustic-whistler-fetch-ball-yellow-cobalt": "/assets/balls/pkg-yellow-cobalt.webp?v=pkg4",
  "max-glow-night-fetch-ball-luminescent-mint": "/assets/balls/pkg-glow-mint.webp?v=pkg4",
  "heavy-chewer-tough-ball-crimson-obsidian": "/assets/balls/pkg-crimson-black.webp?v=pkg4",
  "soft-bounce-fetch-ball-lavender-sage-mint": "/assets/balls/pkg-lavender-mint.webp?v=pkg4",
  "4-color-retail-value-pack-custom-pantone-oem": "/assets/balls/pkg-multipack-4color.webp?v=pkg4",
};

const PACKAGING_3P_MAP: Record<string, string> = {
  "ultra-fetch-ball-signature-orange-navy": "/assets/balls/pkg-3pack-orange-navy.webp?v=pkg4",
  "ultra-fetch-ball-pastel-sky-pink": "/assets/balls/pkg-3pack-sky-pink.webp?v=pkg4",
  "all-terrain-fetch-ball-volt-lime-charcoal": "/assets/balls/pkg-3pack-lime-charcoal.webp?v=pkg4",
  "hydro-float-water-fetch-ball-aqua-coral": "/assets/balls/pkg-3pack-aqua-coral.webp?v=pkg4",
  "acoustic-whistler-fetch-ball-yellow-cobalt": "/assets/balls/pkg-3pack-yellow-cobalt.webp?v=pkg4",
  "max-glow-night-fetch-ball-luminescent-mint": "/assets/balls/pkg-3pack-glow-mint.webp?v=pkg4",
  "heavy-chewer-tough-ball-crimson-obsidian": "/assets/balls/pkg-3pack-crimson-black.webp?v=pkg4",
  "soft-bounce-fetch-ball-lavender-sage-mint": "/assets/balls/pkg-3pack-lavender-mint.webp?v=pkg4",
  "4-color-retail-value-pack-custom-pantone-oem": "/assets/balls/pkg-3pack-orange-navy.webp?v=pkg4",
};

const BALL_CLOSEUP_MAP: Record<string, string> = {
  "ultra-fetch-ball-signature-orange-navy": "/assets/balls/ball-orange-navy.webp?v=crinkle4",
  "ultra-fetch-ball-pastel-sky-pink": "/assets/balls/ball-sky-pink.webp?v=crinkle4",
  "all-terrain-fetch-ball-volt-lime-charcoal": "/assets/balls/ball-lime-charcoal.webp?v=crinkle4",
  "hydro-float-water-fetch-ball-aqua-coral": "/assets/balls/ball-aqua-coral.webp?v=crinkle4",
  "acoustic-whistler-fetch-ball-yellow-cobalt": "/assets/balls/ball-yellow-cobalt.webp?v=crinkle4",
  "max-glow-night-fetch-ball-luminescent-mint": "/assets/balls/ball-glow-mint.webp?v=crinkle4",
  "heavy-chewer-tough-ball-crimson-obsidian": "/assets/balls/ball-crimson-black.webp?v=crinkle4",
  "soft-bounce-fetch-ball-lavender-sage-mint": "/assets/balls/ball-lavender-mint.webp?v=crinkle4",
  "4-color-retail-value-pack-custom-pantone-oem": "/assets/balls/ball-multipack-4color.webp?v=crinkle4",
};

function normalizeRawProduct(
  slug: string,
  data: Partial<Product> & { title: string; category?: string }
): CatalogProduct {
  const bustAssetUrl = (u: string) => {
    if (!u) return u;
    const base = u.split("?")[0];
    if (base === "/assets/balls/oem-factory-pack.webp") {
      return "/assets/balls/pkg-lineup-flat.webp?v=pkg4";
    }
    if (base.startsWith("/assets/balls/pkg-3pack-")) {
      return `${base}?v=pkg4`;
    }
    if (base.startsWith("/assets/balls/pkg-")) {
      return `${base}?v=pkg4`;
    }
    if (base.startsWith("/assets/balls/ball-") && base.endsWith("-side.webp")) {
      return `${base}?v=crinkle5`;
    }
    if (base.startsWith("/assets/balls/ball-")) {
      return `${base}?v=crinkle4`;
    }
    return u;
  };

  const uploadedSrc = data.featured_image?.src || "";
  const ballImage =
    BALL_CLOSEUP_MAP[slug] || bustAssetUrl(data.image_url || "/assets/balls/ball-orange-navy.webp");
  const packagingImage = PACKAGING_MAP[slug] || "";
  const pack3Image = PACKAGING_3P_MAP[slug] || "/assets/balls/pkg-3pack-orange-navy.webp?v=pkg4";
  const primaryImage = uploadedSrc
    ? bustAssetUrl(uploadedSrc)
    : packagingImage || ballImage;

  const rawGallery = (data.gallery_urls || "")
    .split(/\r?\n/)
    .map((s) => bustAssetUrl(s.trim()))
    .filter(Boolean);

  const orderedGalleryCandidates = [
    primaryImage,
    pack3Image,
    ballImage,
    "/assets/balls/pkg-lineup-flat.webp?v=pkg4",
    ...rawGallery,
    "/assets/balls/pkg-2pack-angle.webp?v=pkg4",
  ].filter(Boolean);

  const seenPaths = new Set<string>();
  const gallery: string[] = [];
  for (const url of orderedGalleryCandidates) {
    const key = url.split("?")[0];
    if (!seenPaths.has(key)) {
      seenPaths.add(key);
      gallery.push(url);
    }
  }

  const specs = [
    "High-Bounce Natural Rubber",
    '65mm (2.5") • 85g',
    "Floats on Water",
    "Launcher Compatible",
  ];

  const rawCategory = data.category || "Ultra Rubber";
  const category = CONSOLIDATED_TO_ULTRA.has(rawCategory) ? "Ultra Rubber" : rawCategory;

  const cleanTitle = (data.title || "")
    .replace(/\bHydro-Float E-TPU\b/gi, "Hydro-Float")
    .replace(/\bE-TPU\b/gi, "Natural Rubber");

  const cleanShortDesc = (data.short_description || "")
    .replace(/lightweight closed-cell E-TPU\s*&\s*waterproof rubber/gi, "65mm (85g) high-buoyancy waterproof natural rubber")
    .replace(/\bclosed-cell E-TPU\b/gi, "high-buoyancy natural rubber")
    .replace(/\bE-TPU\b/gi, "natural rubber");

  return {
    id: data.id || slug,
    slug,
    title: cleanTitle,
    category,
    featured: Boolean(data.featured),
    sortOrder: typeof data.sort_order === "number" ? data.sort_order : 999,
    moq: data.moq || "MOQ 1,000 PCS • Custom Colors & Logo",
    specs,
    shortDescription: cleanShortDesc,
    description: Array.isArray(data.description) ? (data.description as PortableTextBlock[]) : [],
    primaryImage,
    ballImage,
    packagingImage: packagingImage || primaryImage,
    pack3Image,
    gallery: gallery.slice(0, 5),
    swatches: SWATCH_MAP[slug] || ["#F26522", "#17181A"],
  };
}

function getSeedFallbackProducts(): CatalogProduct[] {
  const seeded = (seedData as unknown as {
    content?: {
      products?: Array<{
        id: string;
        slug: string;
        data: Partial<Product> & { title: string; category?: string };
      }>;
    };
  }).content?.products;

  if (!Array.isArray(seeded)) return [];
  return seeded
    .map((item) => normalizeRawProduct(item.slug, { ...item.data, id: item.id }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

export function getSeedFallbackPage(slug: string): { title: string; content: PortableTextBlock[] } | null {
  const seededPages = (seedData as unknown as {
    content?: {
      pages?: Array<{
        slug: string;
        data: { title: string; content: PortableTextBlock[] };
      }>;
    };
  }).content?.pages;

  const found = seededPages?.find((p) => p.slug === slug);
  return found ? found.data : null;
}

export async function loadAllProducts() {
  const { entries, cacheHint } = await getEmDashCollection("products", {
    status: "published",
    limit: 200,
  });

  if (entries && entries.length > 0) {
    const ballEntries = entries.filter((e) => !LEGACY_CATEGORIES.has(e.data.category || ""));
    if (ballEntries.length > 0) {
      const products = ballEntries
        .map((e) => normalizeRawProduct(e.id, e.data))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
      return { products, cacheHint, source: "cms" as const };
    }
  }

  return {
    products: getSeedFallbackProducts(),
    cacheHint,
    source: "seed-fallback" as const,
  };
}

export async function loadProductBySlug(slug: string) {
  const { entry, cacheHint } = await getEmDashEntry("products", slug);
  if (entry && !LEGACY_CATEGORIES.has(entry.data.category || "")) {
    return {
      product: normalizeRawProduct(entry.id, entry.data),
      entry,
      cacheHint,
    };
  }

  const fallback = getSeedFallbackProducts().find((p) => p.slug === slug) ?? null;
  return {
    product: fallback,
    entry: null,
    cacheHint,
  };
}

export function getCategoryCounts(products: CatalogProduct[]) {
  const counts = new Map<string, number>();
  for (const p of products) {
    counts.set(p.category, (counts.get(p.category) || 0) + 1);
  }
  const ordered: { name: string; count: number }[] = [];
  for (const name of CATEGORY_ORDER) {
    const c = counts.get(name);
    if (c) {
      ordered.push({ name, count: c });
      counts.delete(name);
    }
  }
  for (const [name, count] of counts.entries()) {
    ordered.push({ name, count });
  }
  return ordered;
}

export function resolveWebhookUrl(_locals?: App.Locals): string {
  const cfEnv = env as unknown as Record<string, string | undefined>;
  return cfEnv?.PUBLIC_LEAD_WEBHOOK_URL || import.meta.env.PUBLIC_LEAD_WEBHOOK_URL || "";
}
