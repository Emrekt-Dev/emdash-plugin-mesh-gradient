export interface MeshPoint {
	x: number; // 0..1
	y: number; // 0..1
	color: string;
	radius: number; // fraction of the longest side
}

export interface MeshConfig {
	background: string;
	points: MeshPoint[];
	grain: number; // 0..1
	softness: number; // 0..1 — gradient falloff
}

export const PALETTES: Record<string, string[]> = {
	Forest: ["#1f8a70", "#2fa66a", "#8fd19e", "#176b5c", "#5bbf8a"],
	Dusk: ["#c4a7f5", "#8b7cf6", "#4f6bed", "#2b84f0", "#a78bfa"],
	Ember: ["#ff7a2f", "#ff9a7a", "#ffc0c8", "#ff6a1a", "#f9a58f"],
	Ocean: ["#0f4c81", "#1fa2c4", "#7fdbda", "#2a6fdb", "#bde8f5"],
	Sunset: ["#ff5e62", "#ff9966", "#ffd194", "#b24592", "#f15f79"],
	Mono: ["#f5f5f5", "#bdbdbd", "#6b6b6b", "#2b2b2b", "#d9d9d9"],
};

export function mulberry32(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function randomMesh(palette: string[], seed: number, count = 5): MeshConfig {
	const rnd = mulberry32(seed);
	const points: MeshPoint[] = Array.from({ length: count }, (_, i) => ({
		x: 0.05 + rnd() * 0.9,
		y: 0.05 + rnd() * 0.9,
		color: palette[(i + Math.floor(rnd() * palette.length)) % palette.length]!,
		radius: 0.45 + rnd() * 0.4,
	}));
	return { background: palette[Math.floor(rnd() * palette.length)]!, points, grain: 0.08, softness: 0.5 };
}

function hslToHex(h: number, s: number, l: number) {
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255).toString(16).padStart(2, "0");
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

/** Colors that go together: hues from one scheme, spread from darker to lighter. */
export function randomColors(count = 4): string[] {
	const base = Math.random() * 360;
	// neighbouring hues, neighbours plus an opposite accent, or three-way
	const schemes = [[0, 25, -25, 45], [0, 30, -30, 180], [0, 120, 240, 20]];
	const hues = schemes[Math.floor(Math.random() * schemes.length)]!;
	const saturation = 0.5 + Math.random() * 0.4;
	return Array.from({ length: count }, (_, i) =>
		hslToHex((base + hues[i % hues.length]! + 360) % 360, saturation, 0.3 + (0.5 * i) / Math.max(1, count - 1) + Math.random() * 0.08),
	);
}

function hexToRgb(hex: string) {
	const h = hex.replace("#", "");
	const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
	return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function renderMesh(canvas: HTMLCanvasElement, cfg: MeshConfig, width: number, height: number, seed = 1) {
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d")!;
	ctx.fillStyle = cfg.background;
	ctx.fillRect(0, 0, width, height);
	const longest = Math.max(width, height);
	for (const p of cfg.points) {
		const { r, g, b } = hexToRgb(p.color);
		const cx = p.x * width;
		const cy = p.y * height;
		const rad = p.radius * longest;
		const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
		// smooth eased falloff — more stops = fewer visible rings
		const steps = 8;
		const power = 1 + cfg.softness * 2;
		for (let i = 0; i <= steps; i++) {
			const t = i / steps;
			grad.addColorStop(t, `rgba(${r},${g},${b},${Math.pow(1 - t, power).toFixed(4)})`);
		}
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);
	}
	if (cfg.grain > 0) {
		const img = ctx.getImageData(0, 0, width, height);
		const d = img.data;
		const rnd = mulberry32(seed * 9973);
		const amp = cfg.grain * 60;
		for (let i = 0; i < d.length; i += 4) {
			const n = (rnd() - 0.5) * amp;
			d[i] = d[i]! + n;
			d[i + 1] = d[i + 1]! + n;
			d[i + 2] = d[i + 2]! + n;
		}
		ctx.putImageData(img, 0, 0);
	}
}
