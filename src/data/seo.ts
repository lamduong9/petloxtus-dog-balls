import type { CatalogProduct } from "./catalog";

export const SITE_URL = "https://chopkii.com";
export const BRAND_NAME = "Chopkii®";
export const LEGAL_NAME = "DeLam International Co., Ltd.";
export const DEFAULT_OG_IMAGE = "/assets/brand/chopkii-og-default.jpg";
export const DEFAULT_OG_IMAGE_ALT =
  'Chopkii 65mm (2.5") 85g Natural Rubber Dog Fetch Balls — Matte Black & Orange 1-Pack & 2-Pack Retail Packaging from Vietnam OEM Factory';

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return `${SITE_URL}${DEFAULT_OG_IMAGE}`;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const clean = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_URL}${clean}`;
}

export function buildCanonicalUrl(pathname: string): string {
  const cleanPath = (pathname || "/").split("?")[0].split("#")[0];
  if (cleanPath === "/" || cleanPath === "") return `${SITE_URL}/`;
  const normalized = cleanPath.endsWith("/") ? cleanPath.slice(0, -1) : cleanPath;
  return `${SITE_URL}${normalized.startsWith("/") ? normalized : `/${normalized}`}`;
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: "Chopkii",
    alternateName: "Chopkii®",
    legalName: LEGAL_NAME,
    url: `${SITE_URL}/`,
    logo: {
      "@type": "ImageObject",
      url: toAbsoluteUrl("/assets/brand/chopkii-badge-r-white-bg.png"),
      width: 1376,
      height: 768,
    },
    image: toAbsoluteUrl(DEFAULT_OG_IMAGE),
    description:
      'Direct Vietnam B2B & OEM/ODM manufacturer of 65mm (2.5") 85g high-bounce natural rubber dog fetch balls. 100% squeaker-free, floats on water, 1/2/3/4-Pack retail packaging, 48h samples, FOB Hai Phong.',
    email: "info@chopkii.com",
    telephone: "+84-977-654-455",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Nghia Tan Village, Quy Nhat Commune",
      addressRegion: "Ninh Binh",
      addressCountry: "VN",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "sales",
        telephone: "+84-977-654-455",
        email: "info@chopkii.com",
        areaServed: "Worldwide",
        availableLanguage: [
          "English",
          "Vietnamese",
          "Chinese",
          "German",
          "French",
          "Japanese",
          "Korean",
        ],
      },
    ],
    sameAs: [
      "https://www.facebook.com/Chopkii/",
      "https://www.instagram.com/chopkii/",
      "https://x.com/chopkii",
    ],
  };
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: `${SITE_URL}/`,
    name: "Chopkii® — Vietnam Natural Rubber Dog Fetch Balls Manufacturer",
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: ["en", "vi", "zh", "de", "fr", "ja", "ko"],
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildItemListJsonLd(
  products: CatalogProduct[],
  listName = 'Chopkii 65mm (2.5") Natural Rubber Dog Fetch Balls Catalog'
): Record<string, unknown> {
  return {
    "@type": "ItemList",
    name: listName,
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: buildCanonicalUrl(`/products/${product.slug}`),
      name: product.title,
      image: toAbsoluteUrl(product.primaryImage),
    })),
  };
}

export function buildProductJsonLd(product: CatalogProduct): Record<string, unknown> {
  const productUrl = buildCanonicalUrl(`/products/${product.slug}`);
  const images = Array.from(
    new Set(
      [
        product.primaryImage,
        product.pack3Image,
        product.ballImage,
        ...(product.gallery || []),
      ]
        .filter(Boolean)
        .map((img) => toAbsoluteUrl(img))
    )
  );

  return {
    "@type": "Product",
    "@id": `${productUrl}#product`,
    name: product.title,
    url: productUrl,
    sku: `CHOPKII-${product.slug.slice(0, 24).toUpperCase()}`,
    category: "Pet Supplies > Dog Toys > Fetch Balls",
    description:
      product.shortDescription ||
      `${product.title} — 65mm (2.5") 85g high-bounce natural rubber dog fetch ball manufactured in Vietnam by ${LEGAL_NAME}.`,
    image: images,
    brand: {
      "@type": "Brand",
      name: "Chopkii",
    },
    manufacturer: {
      "@id": `${SITE_URL}/#organization`,
    },
    material: "100% Non-Toxic Natural Rubber",
    weight: {
      "@type": "QuantitativeValue",
      value: 85,
      unitCode: "GRM",
    },
    additionalProperty: [
      { "@type": "PropertyValue", name: "Diameter", value: '65 mm (2.5") Universal Launcher Fit' },
      { "@type": "PropertyValue", name: "Weight", value: "85 g" },
      { "@type": "PropertyValue", name: "Acoustic Design", value: "100% Squeaker-Free & Whistle-Free" },
      { "@type": "PropertyValue", name: "Buoyancy", value: "Floats on Water" },
      { "@type": "PropertyValue", name: "Retail Packaging", value: "1-Pack, 2-Pack, 3-Pack, 4-Pack Flat-Sealed Cards" },
      { "@type": "PropertyValue", name: "MOQ", value: product.moq || "MOQ: 1,000 PCS" },
      { "@type": "PropertyValue", name: "Sample Dispatch", value: "Ready to dispatch within 48h" },
      { "@type": "PropertyValue", name: "Export Port", value: "FOB Hai Phong, Viet Nam" },
    ],
    offers: {
      "@type": "Offer",
      url: productUrl,
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      businessFunction: "http://purl.org/goodrelations/v1#Sell",
      eligibleQuantity: {
        "@type": "QuantitativeValue",
        minValue: 1000,
        unitText: "PCS",
      },
      seller: {
        "@id": `${SITE_URL}/#organization`,
      },
    },
  };
}

export function buildFaqJsonLd(
  faqs: Array<{ q: string; a: string }>
): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function buildServiceJsonLd(): Record<string, unknown> {
  return {
    "@type": "Service",
    "@id": `${SITE_URL}/services#service`,
    name: 'OEM & ODM 65mm (2.5") Natural Rubber Dog Fetch Ball Manufacturing',
    serviceType: "OEM / ODM Pet Toy Manufacturing & Retail Packaging",
    provider: {
      "@id": `${SITE_URL}/#organization`,
    },
    areaServed: ["United States", "European Union", "United Kingdom", "Japan", "South Korea", "Australia", "Worldwide"],
    description:
      'Direct Vietnam OEM/ODM manufacturing of 65mm (2.5") 85g high-bounce natural rubber dog fetch balls: custom dual-color molding, private-label 1/2/3/4-Pack flat-sealed retail cards, 48h ready-stock sample dispatch, Vietnam C/O (19 FTAs), and FOB Hai Phong shipping.',
    url: `${SITE_URL}/services`,
  };
}
