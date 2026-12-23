import { renderMesh, type MeshConfig } from "./mesh";
import { renderLines, type LineLayer } from "./lines";

export interface Background {
	mode: "gradient" | "solid" | "image" | "transparent";
	color: string; // solid colour, also shows behind a "contain" image
	image: HTMLImageElement | null;
	fit: "cover" | "contain";
	zoom: number;
	x: number; // -1..1
	y: number;
	tint: string;
	tintAmount: number; // 0..1
}

export const DEFAULT_BACKGROUND: Background = {
	mode: "gradient",
	color: "#1d1b1b",
	image: null,
	fit: "cover",
	zoom: 1,
	x: 0,
	y: 0,
	tint: "#000000",
	tintAmount: 0,
};

/** Background first, then the line overlay. */
export function renderScene(
	canvas: HTMLCanvasElement,
	{ mesh, background: bg, layers }: { mesh: MeshConfig; background: Background; layers: LineLayer[] },
	width: number,
	height: number,
	seed: number,
) {
	if (bg.mode === "gradient") {
		renderMesh(canvas, mesh, width, height, seed);
	} else {
		canvas.width = width;
		canvas.height = height;
		// resizing cleared the canvas, so "transparent" needs nothing drawn
		const ctx = canvas.getContext("2d")!;
		if (bg.mode !== "transparent") {
			ctx.fillStyle = bg.color;
			ctx.fillRect(0, 0, width, height);
		}
		if (bg.mode === "image" && bg.image) {
			const { naturalWidth: iw, naturalHeight: ih } = bg.image;
			const fit = bg.fit === "cover" ? Math.max : Math.min;
			const scale = fit(width / iw, height / ih) * bg.zoom;
			const dw = iw * scale;
			const dh = ih * scale;
			// x/y slide the image through the space left over (or cropped off)
			ctx.drawImage(bg.image, ((width - dw) / 2) * (1 + bg.x), ((height - dh) / 2) * (1 + bg.y), dw, dh);
			if (bg.tintAmount > 0) {
				ctx.globalAlpha = bg.tintAmount;
				ctx.fillStyle = bg.tint;
				ctx.fillRect(0, 0, width, height);
				ctx.globalAlpha = 1;
			}
		}
	}
	renderLines(canvas, layers);
}
