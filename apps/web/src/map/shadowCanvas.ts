import L from "leaflet";

export interface ShadowOptions extends L.PathOptions {
	shadow?: boolean;
}

const SHADOW = {
	shadowColor: "rgba(0, 0, 0, 0.35)",
	shadowBlur: 5,
	shadowOffsetY: 2,
};

type Stroker = (ctx: CanvasRenderingContext2D, layer: L.Path) => void;

/** A canvas renderer that gives the paths marked with `shadow` a soft drop shadow. */
const ShadowCanvas = L.Canvas.extend({
	_fillStroke(ctx: CanvasRenderingContext2D, layer: L.Path) {
		const proto = L.Canvas.prototype as unknown as { _fillStroke: Stroker };
		if (!(layer.options as ShadowOptions).shadow) {
			proto._fillStroke.call(this, ctx, layer);
			return;
		}
		ctx.save();
		Object.assign(ctx, SHADOW);
		proto._fillStroke.call(this, ctx, layer);
		ctx.restore();
	},
});

export function shadowCanvas(options: L.RendererOptions): L.Canvas {
	return new (
		ShadowCanvas as unknown as new (options: L.RendererOptions) => L.Canvas
	)(options);
}
