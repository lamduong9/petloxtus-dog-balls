/** Resolved media reference from getSiteSettings() */
export interface MediaReference {
	mediaId: string;
	alt?: string;
	url?: string;
}

export interface BlogSiteIdentitySettings {
	title?: string;
	tagline?: string;
	logo?: MediaReference;
	favicon?: MediaReference;
}

const DEFAULT_SITE_TITLE = "Chopkii®";
const DEFAULT_SITE_TAGLINE = 'Vietnam 65mm (2.5") 85g Natural Rubber Dog Fetch Balls Manufacturer';

export function resolveBlogSiteIdentity(settings?: BlogSiteIdentitySettings) {
	const rawTitle = settings?.title?.trim();
	const normalizedTitle =
		!rawTitle || /petloxtus/i.test(rawTitle) ? DEFAULT_SITE_TITLE : rawTitle;
	return {
		siteTitle: normalizedTitle,
		siteTagline: settings?.tagline ?? DEFAULT_SITE_TAGLINE,
		siteLogo: settings?.logo?.url ? settings.logo : null,
	};
}
