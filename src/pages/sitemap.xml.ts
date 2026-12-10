import type { APIRoute } from "astro";
import { loadAllProducts } from "../data/catalog";
import { SITE_URL, toAbsoluteUrl, DEFAULT_OG_IMAGE } from "../data/seo";

export const prerender = false;

function escapeXml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export const GET: APIRoute = async () => {
  const { products } = await loadAllProducts();
  const today = new Date().toISOString().split("T")[0];

  const staticUrls: Array<{
    loc: string;
    changefreq: string;
    priority: string;
    image?: { loc: string; title: string };
  }> = [
    {
      loc: `${SITE_URL}/`,
      changefreq: "weekly",
      priority: "1.0",
      image: {
        loc: toAbsoluteUrl(DEFAULT_OG_IMAGE),
        title: 'Chopkii 65mm (2.5") 85g Natural Rubber Dog Fetch Balls — Vietnam OEM Factory',
      },
    },
    {
      loc: `${SITE_URL}/products`,
      changefreq: "weekly",
      priority: "0.9",
      image: {
        loc: toAbsoluteUrl("/assets/balls/pkg-lineup-flat.webp?v=pkg4"),
        title: "Chopkii Natural Rubber Dog Fetch Balls Full Catalog",
      },
    },
    {
      loc: `${SITE_URL}/services`,
      changefreq: "monthly",
      priority: "0.8",
      image: {
        loc: toAbsoluteUrl("/assets/balls/oem-factory-pack.webp?v=pkg4"),
        title: "Chopkii OEM & Private-Label Retail Packaging Services",
      },
    },
    {
      loc: `${SITE_URL}/us-wholesale-dog-balls`,
      changefreq: "weekly",
      priority: "0.9",
      image: {
        loc: toAbsoluteUrl(DEFAULT_OG_IMAGE),
        title: 'US Wholesale 2.5-Inch (65mm) Natural Rubber Dog Fetch Balls — Vietnam Factory Direct',
      },
    },
    {
      loc: `${SITE_URL}/eu-oem-dog-balls`,
      changefreq: "weekly",
      priority: "0.9",
      image: {
        loc: toAbsoluteUrl("/assets/balls/oem-factory-pack.webp?v=pkg4"),
        title: "EU & UK OEM 65mm Natural Rubber Dog Fetch Balls — EVFTA & REACH Ready",
      },
    },
    {
      loc: `${SITE_URL}/privacy-policy`,
      changefreq: "yearly",
      priority: "0.3",
    },
    {
      loc: `${SITE_URL}/terms-of-service`,
      changefreq: "yearly",
      priority: "0.3",
    },
  ];

  const productUrls = products.map((product) => ({
    loc: `${SITE_URL}/products/${product.slug}`,
    changefreq: "weekly",
    priority: "0.9",
    images: Array.from(
      new Set([product.primaryImage, product.pack3Image, product.ballImage].filter(Boolean))
    ).map((img) => ({
      loc: toAbsoluteUrl(img),
      title: product.title,
    })),
  }));

  const xmlEntries = [
    ...staticUrls.map((u) => {
      const imgBlock = u.image
        ? `\n    <image:image>\n      <image:loc>${escapeXml(u.image.loc)}</image:loc>\n      <image:title>${escapeXml(u.image.title)}</image:title>\n    </image:image>`
        : "";
      return `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${imgBlock}\n  </url>`;
    }),
    ...productUrls.map((u) => {
      const imgBlocks = u.images
        .map(
          (img) =>
            `\n    <image:image>\n      <image:loc>${escapeXml(img.loc)}</image:loc>\n      <image:title>${escapeXml(img.title)}</image:title>\n    </image:image>`
        )
        .join("");
      return `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${imgBlocks}\n  </url>`;
    }),
  ].join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${xmlEntries}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
