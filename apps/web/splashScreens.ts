import { Resvg } from "@resvg/resvg-js";
import type { HtmlTagDescriptor, Plugin } from "vite";
import { splashScene } from "./src/splash/splashScene.ts";

type Orientation = "portrait" | "landscape";

type Screen = {
	width: number;
	height: number;
	ratio: number;
	orientation: Orientation;
};

const screen =
	(orientation: Orientation) =>
	([width, height, ratio]: [number, number, number]): Screen => ({
		width,
		height,
		ratio,
		orientation,
	});

const IPHONES: [number, number, number][] = [
	[440, 956, 3],
	[430, 932, 3],
	[428, 926, 3],
	[420, 912, 3],
	[414, 896, 3],
	[414, 896, 2],
	[414, 736, 3],
	[402, 874, 3],
	[393, 852, 3],
	[390, 844, 3],
	[375, 812, 3],
	[375, 667, 2],
];

const IPADS: [number, number, number][] = [
	[1032, 1376, 2],
	[1024, 1366, 2],
	[834, 1210, 2],
	[834, 1194, 2],
	[834, 1112, 2],
	[820, 1180, 2],
	[810, 1080, 2],
	[768, 1024, 2],
	[744, 1133, 2],
];

export const SCREENS: readonly Screen[] = [
	...IPHONES.map(screen("portrait")),
	...IPADS.map(screen("portrait")),
	...IPADS.map(screen("landscape")),
];

function pixels({ width, height, ratio, orientation }: Screen) {
	const [short, long] = [width * ratio, height * ratio];
	return orientation === "portrait"
		? { width: short, height: long }
		: { width: long, height: short };
}

function fileName(target: Screen): string {
	const { width, height } = pixels(target);
	return `splash/${width}x${height}.png`;
}

function link(target: Screen): HtmlTagDescriptor {
	const { width, height, ratio, orientation } = target;
	return {
		tag: "link",
		attrs: {
			rel: "apple-touch-startup-image",
			media: `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: ${orientation})`,
			href: `/${fileName(target)}`,
		},
		injectTo: "head",
	};
}

function render(target: Screen): Buffer {
	const { width, height } = pixels(target);
	return new Resvg(splashScene(width, height)).render().asPng();
}

export function splashScreens(): Plugin {
	return {
		name: "splash-screens",
		apply: "build",
		transformIndexHtml: () => [
			{
				tag: "meta",
				attrs: { name: "apple-mobile-web-app-capable", content: "yes" },
				injectTo: "head",
			},
			...SCREENS.map(link),
		],
		generateBundle() {
			for (const target of SCREENS) {
				this.emitFile({
					type: "asset",
					fileName: fileName(target),
					source: render(target),
				});
			}
		},
	};
}
