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
				fileName: "llms.txt",
				source: [
					"# Tawhiri",
					"",
					"> High altitude balloon flight path prediction: launch, burst and landing forecasts from GFS wind data, and searches of a launch window for flights that satisfy rules.",
					"",
					"Please identify yourself through your User-Agent header, ideally `<AppName>:<your website/email>`. No authentication is needed.",
					"",
					"## API",
					"",
					`- [API documentation](${origin}/api/v2/docs): Interactive reference for the REST API`,
					`- [OpenAPI specification](${origin}/api/v2/openapi.json): Machine-readable description of every endpoint`,
					`- [MCP server](${origin}/api/v2/mcp): Streamable HTTP Model Context Protocol endpoint with tools to predict flights, search launch windows with plans, and look up elevation and forecast datasets`,
					"",
					"## Source",
					"",
					"- [GitHub repository](https://github.com/oliverphardman/tawhiri): Code, issues and documentation",
					"",
				].join("\n"),
			});
			this.emitFile({
				type: "asset",
				fileName: "humans.txt",
				source: [
					"/* TEAM */",
					"Maintainer: Oliver Hardman",
					"GitHub: https://github.com/oliverphardman",
					"",
					"/* THANKS */",
					"Original Tawhiri authors at the Cambridge University Spaceflight: https://github.com/oliverphardman/tawhiri/blob/main/AUTHORS.md",
					"",
					"/* SITE */",
					"Standards: HTML5, CSS3, TypeScript",
					"Components: Leaflet, Vite",
					"",
				].join("\n"),
			});
			this.emitFile({
				type: "asset",
				fileName: "sitemap.xml",
				source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n\t<url><loc>${origin}/</loc></url>\n\t<url><loc>${origin}/api/v2/docs</loc></url>\n</urlset>\n`,
			});
		},
	};
}
