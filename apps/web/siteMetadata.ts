import type { Plugin } from "vite";

const SITE_URL_PLACEHOLDER = "%SITE_URL%";

export function siteMetadata(siteUrl: string): Plugin {
	if (!URL.canParse(siteUrl)) {
		throw new Error(`VITE_SITE_URL must be an absolute URL, got "${siteUrl}"`);
	}
	const origin = new URL(siteUrl).origin;

	return {
		name: "site-metadata",
		transformIndexHtml: (html) => html.replaceAll(SITE_URL_PLACEHOLDER, origin),
		generateBundle() {
			this.emitFile({
				type: "asset",
				fileName: "robots.txt",
				source: `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
			});
			this.emitFile({
				type: "asset",
				fileName: "sitemap.xml",
				source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n\t<url><loc>${origin}/</loc></url>\n</urlset>\n`,
			});
		},
	};
}
