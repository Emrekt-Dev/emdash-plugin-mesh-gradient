/**
 * Line overlay engine. Every pattern is first turned into polylines, which are
 * then copied (symmetry), distorted and stroked by the same code, so any
 * distortion or style setting works with any shape.
 *
 * All lengths are in "units": 1000 units = the longest side of the image, so
 * the preview and the full-size export look identical.
 */
import { mulberry32 } from "./mesh";

export const LINE_TYPES = {
	straight: "Straight lines",
	waves: "Waves",
	zigzag: "Zigzag",
	rings: "Rings, polygons & stars",
	rays: "Rays",
	spiral: "Spiral",
	contours: "Contours (organic)",
	custom: "Your own shape",
} as const;

export const DOT_TYPES = {
	dotGrid: "Square grid",
	dotHex: "Honeycomb",
	dotRings: "Rings, polygons & stars",
	dotRays: "Rays",
	dotSunflower: "Sunflower spiral",
	dotWaves: "Waves",
	dotScatter: "Random scatter",
	dotContours: "Contours (organic)",
	dotCustom: "Your own shape",
} as const;

export const DOT_SHAPES = {
	circle: "Circle",
	ring: "Ring",
	square: "Square",
	diamond: "Diamond",
	triangle: "Triangle",
} as const;

export type DotType = keyof typeof DOT_TYPES;
export type LineType = keyof typeof LINE_TYPES | DotType;

export const isDotType = (type: LineType): type is DotType => type in DOT_TYPES;

// these dot patterns are dots placed along the matching line pattern
const ALONG: Partial<Record<LineType, keyof typeof LINE_TYPES>> = {
	dotRings: "rings",
	dotRays: "rays",
	dotWaves: "waves",
	dotContours: "contours",
	dotCustom: "custom",
};

export interface LineLayer {
	id: string;
	visible: boolean;
	type: LineType;
	seed: number;

	// line style
	color: string;
	color2: string;
	useGradient: boolean;
	gradientAngle: number;
	width: number;
	spacing: number; // distance between lines: smaller = denser
	opacity: number;
	blend: GlobalCompositeOperation;
	dash: number; // 0 with a round cap = dots
	gap: number; // 0 = solid line
	cap: CanvasLineCap;
	glow: number;

	// placement
	angle: number;
	x: number; // -0.5..0.5 of image width
	y: number;
	copies: number; // rotated copies of the whole pattern
	copyAngle: number; // degrees between copies

	// dot layers only; their dot size is `width`
	copyScale: number; // percent each copy is larger than the one before
	along: number; // distance between dots on a line, ring, ray or shape
	dotShape: keyof typeof DOT_SHAPES;
	sizeJitter: number; // 0..1 random dot size

	// shape settings (only some apply to each type)
	amplitude: number; // waves, zigzag
	wavelength: number;
	phaseShift: number; // degrees added per line
	sides: number; // rings: 0 = circle
	star: number; // rings: 0..1 depth of star points
	ringTwist: number; // degrees added per ring
	rayCount: number;
	innerRadius: number;
	arms: number; // spiral
	levels: number; // contours
	noiseSize: number;
	path: string; // custom: SVG path data in a 100×100 box
	repeat: "tile" | "nested" | "stack";
	shapeSize: number;

	// distortion
	spacingGrowth: number; // -1..1 lines spread out or bunch up
	bend: number; // wave distortion strength
	bendSize: number;
	turbulence: number; // noise distortion strength
	turbulenceSize: number;
	swirl: number; // degrees

	// optional shape that holds the lines
	frame: boolean;
	frameSides: number; // below 3 = circle
	frameSize: number; // fraction of the shorter image side
	frameRotation: number;
	frameX: number; // -0.5..0.5 of image width
	frameY: number;
	frameOutline: number; // outline width, 0 = none

	// thickness ramp and fade
	taper: number; // width multiplier at the far end, 1 = none
	taperAngle: number;
	fade: "none" | "linear" | "center" | "edges";
	fadeAngle: number;
	fadeAmount: number; // 0..1
}

export const DEFAULT_PATH = "M50 5 L61 38 L95 38 L68 59 L78 93 L50 72 L22 93 L32 59 L5 38 L39 38 Z";

export function newLayer(patch: Partial<LineLayer> = {}): LineLayer {
	return {
		id: Math.random().toString(36).slice(2, 9),
		visible: true,
		type: "straight",
		seed: Math.floor(Math.random() * 1e6),
		color: "#ffffff",
		color2: "#ffd194",
		useGradient: false,
		gradientAngle: 0,
		width: 2,
		spacing: 32,
		opacity: 0.8,
		blend: "source-over",
		dash: 12,
		gap: 0,
		cap: "round",
		glow: 0,
		angle: 45,
		x: 0,
		y: 0,
		copies: 1,
		copyAngle: 60,
		copyScale: 0,
		along: 24,
		dotShape: "circle",
		sizeJitter: 0,
		amplitude: 30,
		wavelength: 200,
		phaseShift: 0,
		sides: 0,
		star: 0,
		ringTwist: 0,
		rayCount: 48,
		innerRadius: 0,
		arms: 1,
		levels: 14,
		noiseSize: 280,
		path: DEFAULT_PATH,
		repeat: "tile",
		shapeSize: 160,
		spacingGrowth: 0,
		bend: 0,
		bendSize: 400,
		turbulence: 0,
		turbulenceSize: 300,
		swirl: 0,
		frame: false,
		frameSides: 0,
		frameSize: 0.8,
		frameRotation: 0,
		frameX: 0,
		frameY: 0,
		frameOutline: 3,
		taper: 1,
		taperAngle: 0,
		fade: "none",
		fadeAngle: 0,
		fadeAmount: 0.8,
		...patch,
	};
}

export const PRESETS: Record<string, () => LineLayer[]> = {
	"Blank lines": () => [newLayer()],
	"Dotted diagonals": () => [newLayer({ angle: -50, width: 3, spacing: 40, dash: 0, gap: 9 })],
	"Gold lattice": () => [
		newLayer({ angle: 90, copies: 3, copyAngle: 60, width: 1.2, spacing: 48, color: "#c9a24a", opacity: 1 }),
		newLayer({ angle: 0, copies: 3, copyAngle: 60, width: 1, spacing: 83.14, color: "#c9a24a", opacity: 0.8 }),
	],
	"Zebra flow": () => [
		newLayer({ angle: -15, width: 13, spacing: 30, color: "#ffffff", opacity: 1, turbulence: 150, turbulenceSize: 460, bend: 60, bendSize: 700, seed: 7 }),
	],
	"Fading bars": () => [newLayer({ angle: 90, width: 46, spacing: 55, taper: 0.06, cap: "butt", color: "#ffffff", opacity: 1 })],
	"Topographic": () => [newLayer({ type: "contours", width: 1.8, levels: 14, noiseSize: 280, glow: 6, angle: 0 })],
	"Ripple rings": () => [newLayer({ type: "rings", spacing: 36, width: 2.5, angle: 0 })],
	"Twisted squares": () => [newLayer({ type: "rings", sides: 4, spacing: 26, ringTwist: 4, angle: 0 })],
	"Sunburst": () => [newLayer({ type: "rays", rayCount: 72, width: 6, innerRadius: 90, angle: 0 })],
	"Spiral": () => [newLayer({ type: "spiral", arms: 3, spacing: 60, width: 3, angle: 0 })],
	"Star tiles": () => [newLayer({ type: "custom", angle: 0, shapeSize: 110, spacing: 30, width: 1.5 })],
};

export function newDotLayer(patch: Partial<LineLayer> = {}): LineLayer {
	return newLayer({ type: "dotGrid", width: 10, spacing: 34, angle: 0, opacity: 1, ...patch });
}

export const DOT_PRESETS: Record<string, () => LineLayer[]> = {
	"Dot grid": () => [newDotLayer()],
	"Moiré twist": () => [newDotLayer({ copies: 2, copyAngle: 10 })],
	"Moiré bulge": () => [newDotLayer({ copies: 2, copyAngle: 0, copyScale: 3 })],
	"Halftone fade": () => [newDotLayer({ type: "dotHex", width: 22, spacing: 28, angle: 15, taper: 0.05 })],
	"Sunflower": () => [newDotLayer({ type: "dotSunflower", width: 9, spacing: 20 })],
	"Dot rings": () => [newDotLayer({ type: "dotRings", width: 7, spacing: 34, along: 20 })],
	"Dotted waves": () => [newDotLayer({ type: "dotWaves", width: 7, spacing: 36, along: 16, phaseShift: 20 })],
	"Star dust": () => [newDotLayer({ type: "dotScatter", width: 8, spacing: 36, sizeJitter: 0.85, glow: 8 })],
	"Dot topography": () => [newDotLayer({ type: "dotContours", width: 5, along: 11 })],
};

const between = (min: number, max: number) => min + Math.random() * (max - min);
const whole = (min: number, max: number) => Math.round(between(min, max));
const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)]!;
const chance = (p: number) => Math.random() < p;

// mostly white and near-black, which stand out on the widest range of backgrounds
const RANDOM_COLORS = ["#ffffff", "#ffffff", "#ffffff", "#111111", "#111111", "#ffd194", "#c9a24a", "#ff5e62"];

/**
 * A random layer. Ranges are narrower than the sliders allow, so that results
 * stay visible and fast to draw.
 */
export function randomLayer(patch: Partial<LineLayer> = {}): LineLayer {
	const type = patch.type ?? pick(["straight", "straight", "waves", "zigzag", "rings", "rays", "spiral", "contours"] as const);
	const open = type === "straight" || type === "waves" || type === "zigzag";
	const copies = open && chance(0.3) ? whole(2, 3) : 1;
	const width = copies > 1 ? between(1.25, 2.75) : chance(0.2) ? between(6, 16) : between(1.75, 4.5);
	const dashed = width < 6 && chance(0.25);
	return newLayer({
		type,
		width: Math.round(width * 4) / 4,
		spacing: whole(Math.max(copies > 1 ? 36 : 16, width * 2.5), 80),
		copies,
		copyAngle: pick([180 / Math.max(2, copies), 90, 45]),
		color: pick(RANDOM_COLORS),
		color2: pick(RANDOM_COLORS),
		useGradient: chance(0.25),
		gradientAngle: whole(0, 360),
		opacity: Math.round(between(0.8, 1) * 100) / 100,
		dash: dashed ? pick([0, 0, 8, 20]) : 12,
		gap: dashed ? whole(6, 18) : 0,
		glow: chance(0.15) ? whole(4, 12) : 0,
		angle: whole(-18, 18) * 5,
		x: type === "rings" || type === "rays" || type === "spiral" ? Math.round(between(-0.4, 0.4) * 100) / 100 : 0,
		y: type === "rings" || type === "rays" || type === "spiral" ? Math.round(between(-0.4, 0.4) * 100) / 100 : 0,
		amplitude: whole(10, 70),
		wavelength: whole(80, 400),
		phaseShift: chance(0.4) ? whole(-60, 60) : 0,
		sides: chance(0.5) ? whole(3, 8) : 0,
		star: chance(0.25) ? Math.round(between(0.15, 0.5) * 100) / 100 : 0,
		ringTwist: chance(0.5) ? whole(-8, 8) : 0,
		rayCount: whole(24, 160),
		innerRadius: chance(0.5) ? whole(20, 200) : 0,
		arms: whole(1, 8),
		levels: whole(8, 22),
		noiseSize: whole(160, 450),
		spacingGrowth: chance(0.25) ? Math.round(between(-0.5, 0.7) * 20) / 20 : 0,
		bend: open && chance(0.3) ? whole(20, 80) : 0,
		bendSize: whole(250, 800),
		turbulence: type !== "contours" && chance(0.3) ? whole(30, 140) : 0,
		turbulenceSize: whole(250, 600),
		swirl: chance(0.15) ? whole(-180, 180) : 0,
		taper: chance(0.2) ? pick([0.1, 0.3, 2.5, 4]) : 1,
		taperAngle: whole(0, 7) * 45,
		fade: chance(0.25) ? pick(["linear", "center", "edges"] as const) : "none",
		fadeAngle: whole(0, 7) * 45,
		...patch,
	});
}

/** A random dot layer. */
export function randomDotLayer(patch: Partial<LineLayer> = {}): LineLayer {
	const type = patch.type ?? pick(["dotGrid", "dotGrid", "dotHex", "dotRings", "dotRays", "dotSunflower", "dotWaves", "dotScatter", "dotContours"] as const);
	const lattice = type === "dotGrid" || type === "dotHex";
	const moire = lattice && chance(0.45);
	const scaled = moire && chance(0.4);
	const centred = type === "dotRings" || type === "dotRays" || type === "dotSunflower";
	const base = randomLayer({ type: "straight" }); // shared color, angle, glow and fade choices
	const width = whole(5, 13);
	return newDotLayer({
		...base,
		type,
		width,
		spacing: whole(Math.max(22, width * 2), 56),
		along: whole(Math.max(12, width + 4), 30),
		dotShape: pick(["circle", "circle", "circle", "ring", "square", "diamond", "triangle"] as const),
		sizeJitter: type === "dotScatter" || chance(0.15) ? Math.round(between(0.3, 0.9) * 100) / 100 : 0,
		copies: moire ? 2 : 1,
		copyAngle: scaled ? 0 : whole(4, 20),
		copyScale: scaled ? whole(2, 7) : 0,
		x: centred ? Math.round(between(-0.4, 0.4) * 100) / 100 : 0,
		y: centred ? Math.round(between(-0.4, 0.4) * 100) / 100 : 0,
		dash: 12,
		gap: 0,
		turbulence: type !== "dotContours" && chance(0.2) ? whole(20, 90) : 0,
		bend: lattice && chance(0.2) ? whole(20, 70) : 0,
		taper: chance(0.3) ? pick([0.1, 0.3, 2]) : 1,
		...patch,
	});
}

type Point = [number, number];

const STEP = 5; // sample distance in units

function segment(x1: number, y1: number, x2: number, y2: number): Point[] {
	const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / STEP));
	return Array.from({ length: n + 1 }, (_, i): Point => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n]);
}

/** Line positions from -reach to reach, with optional growing/shrinking spacing. */
function offsets(reach: number, spacing: number, growth: number): number[] {
	const out: number[] = [];
	for (let v = -reach; v <= reach && out.length < 500; ) {
		out.push(v);
		v += Math.max(3, spacing * Math.max(0.1, 1 + (growth * v) / reach));
	}
	return out;
}

function noise2d(seed: number) {
	const rnd = mulberry32(seed);
	const table = Array.from({ length: 256 }, () => rnd());
	const perm = Array.from({ length: 256 }, (_, i) => i);
	for (let i = 255; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[perm[i], perm[j]] = [perm[j]!, perm[i]!];
	}
	const at = (x: number, y: number) => table[perm[(perm[x & 255]! + y) & 255]!]!;
	return (x: number, y: number) => {
		const xi = Math.floor(x);
		const yi = Math.floor(y);
		const xf = x - xi;
		const yf = y - yi;
		const u = xf * xf * (3 - 2 * xf);
		const v = yf * yf * (3 - 2 * yf);
		const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
		const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
		return top + (bottom - top) * v;
	};
}

/** Marching squares over a noise field, joined into continuous lines. */
function contours(layer: LineLayer, reach: number): Point[][] {
	const noise = noise2d(layer.seed);
	const cell = Math.max(7, (reach * 2) / 220);
	const n = Math.ceil((reach * 2) / cell);
	const size = Math.max(40, layer.noiseSize);
	const field = new Float32Array((n + 1) * (n + 1));
	for (let j = 0; j <= n; j++) {
		for (let i = 0; i <= n; i++) {
			const x = (i * cell) / size;
			const y = (j * cell) / size;
			field[j * (n + 1) + i] = noise(x, y) * 0.75 + noise(x * 2.1 + 31, y * 2.1 + 17) * 0.25;
		}
	}
	const lines: Point[][] = [];
	const levels = Math.min(60, Math.max(1, Math.round(layer.levels)));
	for (let l = 1; l <= levels; l++) {
		const level = 0.1 + (0.8 * l) / (levels + 1);
		const points = new Map<string, Point>();
		const links = new Map<string, string[]>();
		for (let j = 0; j < n; j++) {
			for (let i = 0; i < n; i++) {
				const corners = [
					[i, j],
					[i + 1, j],
					[i + 1, j + 1],
					[i, j + 1],
				] as const;
				const hits: string[] = [];
				for (let e = 0; e < 4; e++) {
					const [ax, ay] = corners[e]!;
					const [bx, by] = corners[(e + 1) % 4]!;
					const a = field[ay * (n + 1) + ax]!;
					const b = field[by * (n + 1) + bx]!;
					if (a > level === b > level) continue;
					// edge id is independent of the direction it is walked
					const key = `${Math.min(ax, bx)},${Math.min(ay, by)},${ay === by ? "h" : "v"}`;
					const t = (level - a) / (b - a);
					points.set(key, [(ax + (bx - ax) * t) * cell - reach, (ay + (by - ay) * t) * cell - reach]);
					hits.push(key);
				}
				for (let h = 0; h + 1 < hits.length; h += 2) {
					const a = hits[h]!;
					const b = hits[h + 1]!;
					links.set(a, [...(links.get(a) ?? []), b]);
					links.set(b, [...(links.get(b) ?? []), a]);
				}
			}
		}
		const used = new Set<string>();
		// open lines first (they start at a dead end), then closed loops
		const starts = [...links.keys()].sort((a, b) => links.get(a)!.length - links.get(b)!.length);
		for (const start of starts) {
			if (used.has(start)) continue;
			const line: Point[] = [];
			let key: string | undefined = start;
			while (key) {
				used.add(key);
				line.push(points.get(key)!);
				key = links.get(key)!.find((k) => !used.has(k));
			}
			if (line.length > 2 && links.get(start)!.length > 1) line.push(line[0]!);
			lines.push(line);
		}
	}
	return lines;
}

/** Sample an SVG path (drawn in a 100×100 box) into polylines centred on 0,0 with size 1. */
function samplePath(d: string): Point[][] {
	const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
	el.setAttribute("d", d);
	let length = 0;
	try {
		length = el.getTotalLength();
	} catch {
		return [];
	}
	if (!length || !Number.isFinite(length)) return [];
	const count = Math.min(600, Math.max(24, Math.ceil(length)));
	const step = length / count;
	const lines: Point[][] = [[]];
	let prev: DOMPoint | undefined;
	for (let i = 0; i <= count; i++) {
		const p = el.getPointAtLength(i * step);
		// a jump longer than the sample step means the path lifted the pen
		if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) > step * 1.5) lines.push([]);
		lines[lines.length - 1]!.push([(p.x - 50) / 100, (p.y - 50) / 100]);
		prev = p;
	}
	return lines.filter((l) => l.length > 1);
}

function customShapes(layer: LineLayer, reach: number): Point[][] {
	const base = samplePath(layer.path);
	const size = Math.max(20, layer.shapeSize);
	const out: Point[][] = [];
	const place = (scale: number, dx: number, dy: number, rot = 0) => {
		const c = Math.cos(rot);
		const s = Math.sin(rot);
		for (const line of base) {
			out.push(line.map(([x, y]): Point => [(x * c - y * s) * scale + dx, (x * s + y * c) * scale + dy]));
		}
	};
	if (layer.repeat === "nested") {
		const step = Math.max(4, layer.spacing) * 2;
		for (let i = 1, scale = step; scale < reach * 3 && i <= 200; i++) {
			place(scale, 0, 0, (i * layer.ringTwist * Math.PI) / 180);
			scale += step * Math.max(0.1, 1 + (layer.spacingGrowth * scale) / reach);
		}
	} else if (layer.repeat === "stack") {
		// the shape spans the whole image and is repeated downwards
		for (const v of offsets(reach, layer.spacing, layer.spacingGrowth)) place(size * 8, 0, v);
	} else {
		let pitch = size + layer.spacing;
		pitch = Math.max(pitch, (reach * 2) / 40);
		const n = Math.ceil(reach / pitch);
		for (let j = -n; j <= n; j++) {
			for (let i = -n; i <= n; i++) place(size, i * pitch, j * pitch, ((i + j) * layer.ringTwist * Math.PI) / 180);
		}
	}
	return out;
}

/** Base pattern centred on 0,0, covering a circle of radius `reach`. */
function pattern(layer: LineLayer, reach: number): Point[][] {
	const { type, spacing, spacingGrowth } = layer;
	if (type === "straight") {
		return offsets(reach, spacing, spacingGrowth).map((y) => segment(-reach, y, reach, y));
	}
	if (type === "waves" || type === "zigzag") {
		const wl = Math.max(12, layer.wavelength);
		return offsets(reach + layer.amplitude, spacing, spacingGrowth).map((y, i) => {
			const phase = (i * layer.phaseShift) / 360;
			const line: Point[] = [];
			for (let x = -reach; x <= reach; x += STEP) {
				const t = x / wl + phase;
				const f = type === "waves" ? Math.sin(t * Math.PI * 2) : 4 * Math.abs(t - Math.floor(t + 0.5)) - 1;
				line.push([x, y + f * layer.amplitude]);
			}
			return line;
		});
	}
	if (type === "rings") {
		const sides = layer.sides >= 3 ? Math.round(layer.sides) : 0;
		// pointed shapes need bigger rings to still cover the corners
		const limit = reach * (sides ? 1 / Math.cos(Math.PI / sides) / Math.max(0.2, 1 - layer.star) : 1);
		const radii = offsets(limit / 2, spacing, spacingGrowth).map((v) => v + limit / 2 + spacing / 2);
		return radii.map((r, i) => {
			const twist = (i * layer.ringTwist * Math.PI) / 180;
			const vertex = (k: number, total: number, radius: number): Point => {
				const a = (k / total) * Math.PI * 2 - Math.PI / 2 + twist;
				return [Math.cos(a) * radius, Math.sin(a) * radius];
			};
			if (!sides) {
				const total = Math.min(720, Math.max(36, Math.ceil((r * Math.PI * 2) / STEP)));
				return Array.from({ length: total + 1 }, (_, k) => vertex(k, total, r));
			}
			const total = layer.star > 0 ? sides * 2 : sides;
			const corners = Array.from({ length: total + 1 }, (_, k) => vertex(k, total, layer.star > 0 && k % 2 ? r * (1 - layer.star) : r));
			return corners.slice(1).flatMap((p, k) => segment(corners[k]![0], corners[k]![1], p[0], p[1]));
		});
	}
	if (type === "rays") {
		const count = Math.min(720, Math.max(2, Math.round(layer.rayCount)));
		return Array.from({ length: count }, (_, i) => {
			const a = (i / count) * Math.PI * 2;
			const c = Math.cos(a);
			const s = Math.sin(a);
			return segment(c * layer.innerRadius, s * layer.innerRadius, c * reach, s * reach);
		});
	}
	if (type === "spiral") {
		const arms = Math.min(24, Math.max(1, Math.round(layer.arms)));
		const pitch = Math.max(4, spacing) * arms; // radius gained per turn
		return Array.from({ length: arms }, (_, arm) => {
			const line: Point[] = [];
			for (let r = layer.innerRadius, a = (arm / arms) * Math.PI * 2; r <= reach && line.length < 20000; ) {
				line.push([Math.cos(a) * r, Math.sin(a) * r]);
				const da = Math.min(0.2, STEP / Math.max(r, 1));
				a += da;
				r += (da / (Math.PI * 2)) * pitch * Math.max(0.1, 1 + (spacingGrowth * r) / reach);
			}
			return line;
		});
	}
	if (type === "contours") return contours(layer, reach);
	return customShapes(layer, reach);
}

/** Points spaced evenly along a line. */
function resample(line: Point[], gap: number, out: Point[][]) {
	let length = 0;
	for (let i = 1; i < line.length; i++) length += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
	// whole number of gaps, so closed shapes don't bunch up where they join
	const count = Math.max(1, Math.round(length / gap));
	const step = length / count;
	const [first, last] = [line[0]!, line[line.length - 1]!];
	const closed = Math.hypot(last[0] - first[0], last[1] - first[1]) < 1;
	let walked = 0;
	let next = 0;
	let n = 0;
	for (let i = 1; i < line.length; i++) {
		const [ax, ay] = line[i - 1]!;
		const [bx, by] = line[i]!;
		const d = Math.hypot(bx - ax, by - ay);
		while (d > 0 && next <= walked + d && n < (closed ? count : count + 1)) {
			const t = (next - walked) / d;
			out.push([[ax + (bx - ax) * t, ay + (by - ay) * t]]);
			next = ++n * step;
		}
		walked += d;
	}
}

/** Dot centres, each as a one-point line so placement and distortion apply unchanged. */
function dots(layer: LineLayer, reach: number): Point[][] {
	const along = ALONG[layer.type];
	const out: Point[][] = [];
	if (along) {
		const gap = Math.max(5, layer.along);
		for (const line of pattern({ ...layer, type: along }, reach)) {
			if (line.length > 1) resample(line, gap, out);
			if (out.length > 30000) break;
		}
		return out;
	}
	// keeps the dot count drawable when spacing is tiny
	const spacing = Math.max(8, layer.spacing);
	if (layer.type === "dotSunflower") {
		const golden = Math.PI * (3 - Math.sqrt(5));
		const hole = layer.innerRadius;
		for (let i = 0; i < 30000; i++) {
			const r = Math.sqrt(hole * hole + (i * spacing * spacing) / Math.PI);
			if (r > reach) break;
			out.push([[Math.cos(i * golden) * r, Math.sin(i * golden) * r]]);
		}
		return out;
	}
	const growth = layer.spacingGrowth;
	const centred = (pitch: number) => {
		const n = Math.ceil(reach / pitch);
		return Array.from({ length: n * 2 + 1 }, (_, i) => (i - n) * pitch);
	};
	const hex = layer.type === "dotHex";
	const pitchY = hex ? (spacing * Math.sqrt(3)) / 2 : spacing;
	const xs = growth ? offsets(reach, spacing, growth) : centred(spacing);
	const ys = growth ? offsets(reach, pitchY, growth) : centred(pitchY);
	const scatter = layer.type === "dotScatter";
	const rnd = mulberry32(layer.seed + 3);
	ys.forEach((y, j) => {
		const shift = hex && j % 2 ? spacing / 2 : 0;
		for (const x of xs) {
			if (scatter) out.push([[x + (rnd() - 0.5) * spacing * 1.6, y + (rnd() - 0.5) * spacing * 1.6]]);
			else out.push([[x + shift, y]]);
		}
	});
	return out;
}

/** The containing shape's outline and the point its pattern is centred on. */
function frameShape(layer: LineLayer, w: number, h: number) {
	const sides = layer.frameSides >= 3 ? Math.min(24, Math.round(layer.frameSides)) : 0;
	const corners = sides || 180;
	// flat edge at the bottom before the user's own rotation
	const start = -Math.PI / 2 + (corners % 2 ? 0 : Math.PI / corners);
	const unit = Array.from({ length: corners }, (_, i): Point => {
		const a = start + (i / corners) * Math.PI * 2;
		return [Math.cos(a), Math.sin(a)];
	});
	const xs = unit.map((p) => p[0]);
	const ys = unit.map((p) => p[1]);
	// size and centre by the bounding box, so a triangle doesn't sit high
	const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
	const radius = (Math.max(0.02, layer.frameSize) * Math.min(w, h)) / span;
	const cx = w * (0.5 + layer.frameX);
	const cy = h * (0.5 + layer.frameY) - ((Math.max(...ys) + Math.min(...ys)) / 2) * radius;
	const turn = (layer.frameRotation * Math.PI) / 180;
	const path = new Path2D();
	unit.forEach(([x, y], i) => {
		const px = cx + (x * Math.cos(turn) - y * Math.sin(turn)) * radius;
		const py = cy + (x * Math.sin(turn) + y * Math.cos(turn)) * radius;
		if (i) path.lineTo(px, py);
		else path.moveTo(px, py);
	});
	path.closePath();
	return { path, cx, cy };
}

/** Apply placement and distortion, returning lines in image units. */
function geometry(layer: LineLayer, w: number, h: number, center: { cx: number; cy: number }): Point[][] {
	const cx = center.cx + w * layer.x;
	const cy = center.cy + h * layer.y;
	const reach = Math.hypot(w, h) / 2 + Math.hypot(cx - w / 2, cy - h / 2) + layer.bend + layer.turbulence + 40;
	const base = isDotType(layer.type) ? dots(layer, reach) : pattern(layer, reach);
	const nx = noise2d(layer.seed + 1);
	const ny = noise2d(layer.seed + 2);
	const rnd = mulberry32(layer.seed);
	const phaseA = rnd() * Math.PI * 2;
	const phaseB = rnd() * Math.PI * 2;
	const copies = Math.min(12, Math.max(1, Math.round(layer.copies)));
	const out: Point[][] = [];
	for (let k = 0; k < copies; k++) {
		const rot = ((layer.angle + k * layer.copyAngle) * Math.PI) / 180;
		const c = Math.cos(rot);
		const s = Math.sin(rot);
		const grow = isDotType(layer.type) ? Math.max(0.05, 1 + (k * layer.copyScale) / 100) : 1;
		for (const line of base) {
			out.push(
				line.map(([bpx, bpy]): Point => {
					const px = bpx * grow;
					const py = bpy * grow;
					let x = px * c - py * s;
					let y = px * s + py * c;
					if (layer.swirl) {
						const a = ((layer.swirl * Math.PI) / 180) * Math.max(0, 1 - Math.hypot(x, y) / (reach * 0.8)) ** 2;
						const sx = x * Math.cos(a) - y * Math.sin(a);
						y = x * Math.sin(a) + y * Math.cos(a);
						x = sx;
					}
					x += cx;
					y += cy;
					const bx = x;
					const by = y;
					if (layer.bend) {
						const f = (Math.PI * 2) / Math.max(20, layer.bendSize);
						x += Math.sin(by * f + phaseA) * layer.bend;
						y += Math.sin(bx * f + phaseB) * layer.bend;
					}
					if (layer.turbulence) {
						const size = Math.max(20, layer.turbulenceSize);
						x += (nx(bx / size, by / size) - 0.5) * 2 * layer.turbulence;
						y += (ny(bx / size, by / size) - 0.5) * 2 * layer.turbulence;
					}
					return [x, y];
				}),
			);
		}
	}
	return out;
}

/** Gradient running across the whole image in the given direction. */
function across(ctx: CanvasRenderingContext2D, w: number, h: number, degrees: number) {
	const a = (degrees * Math.PI) / 180;
	const half = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
	return ctx.createLinearGradient(
		w / 2 - Math.cos(a) * half,
		h / 2 - Math.sin(a) * half,
		w / 2 + Math.cos(a) * half,
		h / 2 + Math.sin(a) * half,
	);
}

function stroke(ctx: CanvasRenderingContext2D, layer: LineLayer, lines: Point[][], w: number, h: number) {
	ctx.lineCap = layer.cap;
	ctx.lineJoin = "round";
	ctx.setLineDash(layer.gap > 0 ? [layer.dash, layer.gap] : []);
	if (layer.useGradient) {
		const g = across(ctx, w, h, layer.gradientAngle);
		g.addColorStop(0, layer.color);
		g.addColorStop(1, layer.color2);
		ctx.strokeStyle = g;
	} else {
		ctx.strokeStyle = layer.color;
	}

	if (layer.taper === 1) {
		ctx.lineWidth = layer.width;
		ctx.beginPath();
		for (const line of lines) {
			line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
		}
		ctx.stroke();
		return;
	}

	// Thickness ramp: stroke runs of similar width, keeping the dash rhythm.
	const a = (layer.taperAngle * Math.PI) / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const half = (Math.abs(c) * w + Math.abs(s) * h) / 2 || 1;
	const widthAt = (x: number, y: number) => {
		const t = Math.min(1, Math.max(0, (((x - w / 2) * c + (y - h / 2) * s) / half + 1) / 2));
		return Math.round(layer.width * (1 + (layer.taper - 1) * t) * 4) / 4;
	};
	for (const line of lines) {
		let length = 0;
		let runStart = 0;
		let current = -1;
		for (let i = 1; i < line.length; i++) {
			const [ax, ay] = line[i - 1]!;
			const [bx, by] = line[i]!;
			const width = widthAt((ax + bx) / 2, (ay + by) / 2);
			if (width !== current) {
				if (current > 0) ctx.stroke();
				current = width;
				runStart = length;
				ctx.lineWidth = width;
				ctx.lineDashOffset = runStart;
				ctx.beginPath();
				ctx.moveTo(ax, ay);
			}
			ctx.lineTo(bx, by);
			length += Math.hypot(bx - ax, by - ay);
		}
		if (current > 0) ctx.stroke();
	}
}

function drawDots(ctx: CanvasRenderingContext2D, layer: LineLayer, dotsAt: Point[][], w: number, h: number, frame: Path2D | null, k: number) {
	let paint: string | CanvasGradient = layer.color;
	if (layer.useGradient) {
		paint = across(ctx, w, h, layer.gradientAngle);
		paint.addColorStop(0, layer.color);
		paint.addColorStop(1, layer.color2);
	}
	const a = (layer.taperAngle * Math.PI) / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const half = (Math.abs(c) * w + Math.abs(s) * h) / 2 || 1;
	const rnd = mulberry32(layer.seed + 4);
	const ring = layer.dotShape === "ring";
	const sides = { square: 4, diamond: 4, triangle: 3, circle: 0, ring: 0 }[layer.dotShape];
	const turn = layer.dotShape === "square" ? Math.PI / 4 : -Math.PI / 2;
	ctx.fillStyle = paint;
	ctx.strokeStyle = paint;
	ctx.setLineDash([]);
	for (const [point] of dotsAt) {
		const [x, y] = point!;
		const random = 1 - layer.sizeJitter * rnd();
		let size = layer.width * random;
		if (layer.taper !== 1) {
			const t = Math.min(1, Math.max(0, (((x - w / 2) * c + (y - h / 2) * s) / half + 1) / 2));
			size *= 1 + (layer.taper - 1) * t;
		}
		const r = size / 2;
		if (r <= 0.1 || x < -r || y < -r || x > w + r || y > h + r) continue;
		// whole dots only: a shape never cuts one in half (the test uses canvas pixels)
		if (frame && !ctx.isPointInPath(frame, x * k, y * k)) continue;
		ctx.beginPath();
		if (sides) {
			// squares and triangles are sized up to look as heavy as a circle
			const radius = r * (sides === 3 ? 1.45 : 1.2);
			for (let i = 0; i < sides; i++) {
				const angle = turn + (i / sides) * Math.PI * 2;
				ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
			}
			ctx.closePath();
		} else {
			ctx.arc(x, y, ring ? r * 0.8 : r, 0, Math.PI * 2);
		}
		if (ring) {
			ctx.lineWidth = r * 0.4;
			ctx.stroke();
		} else {
			ctx.fill();
		}
	}
}

function applyFade(ctx: CanvasRenderingContext2D, layer: LineLayer, w: number, h: number) {
	if (layer.fade === "none") return;
	const faded = `rgba(0,0,0,${1 - layer.fadeAmount})`;
	let g: CanvasGradient;
	if (layer.fade === "linear") {
		g = across(ctx, w, h, layer.fadeAngle);
	} else {
		g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
	}
	// "center" fades the middle out, the others fade toward the far end
	g.addColorStop(0, layer.fade === "center" ? faded : "#000");
	g.addColorStop(1, layer.fade === "center" ? "#000" : faded);
	ctx.globalCompositeOperation = "destination-in";
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, w, h);
}

/** Draw the line and dot layers, bottom first, on top of whatever is on the canvas. */
export function renderLines(canvas: HTMLCanvasElement, layers: LineLayer[]) {
	const ctx = canvas.getContext("2d")!;
	const k = Math.max(canvas.width, canvas.height) / 1000;
	const w = canvas.width / k;
	const h = canvas.height / k;
	for (const layer of layers) {
		if (!layer.visible) continue;
		// each layer is drawn opaque on its own canvas so overlaps don't darken
		const off = document.createElement("canvas");
		off.width = canvas.width;
		off.height = canvas.height;
		const o = off.getContext("2d")!;
		o.scale(k, k);
		const frame = layer.frame ? frameShape(layer, w, h) : null;
		const shapes = geometry(layer, w, h, frame ?? { cx: w / 2, cy: h / 2 });
		o.save();
		if (isDotType(layer.type)) {
			drawDots(o, layer, shapes, w, h, frame?.path ?? null, k);
		} else {
			if (frame) o.clip(frame.path);
			stroke(o, layer, shapes, w, h);
		}
		o.restore();
		if (frame && layer.frameOutline > 0) {
			// same colour as the lines, always solid
			o.setLineDash([]);
			o.lineWidth = layer.frameOutline;
			o.lineJoin = "miter";
			if (layer.useGradient) {
				const g = across(o, w, h, layer.gradientAngle);
				g.addColorStop(0, layer.color);
				g.addColorStop(1, layer.color2);
				o.strokeStyle = g;
			} else {
				o.strokeStyle = layer.color;
			}
			o.stroke(frame.path);
		}
		applyFade(o, layer, w, h);

		ctx.save();
		ctx.globalAlpha = layer.opacity;
		ctx.globalCompositeOperation = layer.blend;
		if (layer.glow > 0) {
			ctx.shadowColor = layer.color;
			ctx.shadowBlur = layer.glow * k * 2;
		}
		ctx.drawImage(off, 0, 0);
		ctx.restore();
	}
}
