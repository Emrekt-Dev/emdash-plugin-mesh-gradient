import * as React from "react";
import { apiFetch } from "emdash/plugin-utils";
import { PALETTES, randomColors, randomMesh, type MeshConfig } from "./mesh";
import { Button, Input, Text } from "@cloudflare/kumo";
import {
	ArrowCounterClockwiseIcon, DownloadSimpleIcon, FloppyDiskIcon, MinusIcon, PaletteIcon, PlusIcon, ShuffleIcon, TrashIcon, UploadSimpleIcon,
} from "@phosphor-icons/react";
import { Color, FieldLabel, Section, Select, Slider, row, stack } from "./controls";
import { LinePanel } from "./LinePanel";
import { useDialogs } from "./dialogs";
import type { LineLayer } from "./lines";
import { DEFAULT_BACKGROUND, renderScene, type Background } from "./scene";

const SIZES: Record<string, [number, number]> = {
	"Square 1600×1600": [1600, 1600],
	"Wide 1600×900": [1600, 900],
	"Social 1200×630": [1200, 630],
	"Portrait 1200×1500": [1200, 1500],
};

const FORMATS = {
	png: "PNG (keeps transparency)",
	jpg: "JPG (no transparency)",
	webp: "WebP (small, keeps transparency)",
};
type Format = keyof typeof FORMATS;
const MIME: Record<Format, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

// grey squares behind the preview, to show which parts are see-through
const CHECKERBOARD = "repeating-conic-gradient(#8a8a8a 0% 25%, #a8a8a8 0% 50%) 0 0 / 24px 24px";

export interface SavedMediaItem {
	id: string;
	provider?: string;
	filename?: string;
	mimeType?: string;
	width?: number;
	height?: number;
	alt?: string;
	url?: string;
	storageKey?: string;
	meta?: Record<string, unknown>;
}

const PALETTES_URL = "/_emdash/api/plugins/image-studio/palettes";

async function callPalettes(body?: Record<string, unknown>): Promise<Record<string, string[]>> {
	const res = await apiFetch(PALETTES_URL, body
		? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
		: undefined);
	const json = await res.json().catch(() => null);
	const data = json?.data ?? json;
	if (!res.ok || data?.error) throw new Error(data?.error ?? json?.error?.message ?? `Request failed (${res.status})`);
	return data?.palettes ?? {};
}

export function GradientStudio({ onSaved, initialAlt = "" }: { onSaved?: (item: SavedMediaItem) => void; initialAlt?: string } = {}) {
	const canvasRef = React.useRef<HTMLCanvasElement>(null);
	const imageInput = React.useRef<HTMLInputElement>(null);
	const [palette, setPalette] = React.useState("Random"); // "Random" is not a preset
	const [seed, setSeed] = React.useState(() => Math.floor(Math.random() * 1e6));
	const [size, setSize] = React.useState("Square 1600×1600");
	const [cfg, setCfg] = React.useState<MeshConfig>(() => {
		const colors = randomColors(5);
		const mesh = randomMesh(colors, 1); // same point layout every time, one color each
		return { ...mesh, points: mesh.points.map((p, i) => ({ ...p, color: colors[i % colors.length]! })) };
	});
	const [name, setName] = React.useState("gradient");
	const [format, setFormat] = React.useState<Format>("webp");
	const [alt, setAlt] = React.useState(initialAlt);
	const [status, setStatus] = React.useState<string>("");
	const [busy, setBusy] = React.useState(false);
	const [saved, setSaved] = React.useState<Record<string, string[]>>({});
	React.useEffect(() => {
		callPalettes().then(setSaved).catch((err) => setStatus(`Couldn't load saved palettes: ${err.message}`));
	}, []);
	const allPalettes = React.useMemo(() => ({ ...PALETTES, ...saved }), [saved]);
	const dragging = React.useRef<number | null>(null);
	const [background, setBackground] = React.useState<Background>(DEFAULT_BACKGROUND);
	const [layers, setLayers] = React.useState<LineLayer[]>([]);
	const [selected, setSelected] = React.useState<string | null>(null);
	const [dotLayers, setDotLayers] = React.useState<LineLayer[]>([]);
	const [selectedDot, setSelectedDot] = React.useState<string | null>(null);
	const [drawingOn, setDrawingOn] = React.useState<"lines" | "dots" | null>(null);
	const drawing = drawingOn !== null;
	// the layer whose shape is being drawn
	const drawingId = drawingOn === "dots" ? selectedDot : selected;
	const stroke = React.useRef<string | null>(null); // path being drawn
	const setBg = (patch: Partial<Background>) => setBackground((b) => ({ ...b, ...patch }));

	const loadImage = (file: File) => {
		const url = URL.createObjectURL(file);
		const image = new Image();
		image.onload = () => {
			URL.revokeObjectURL(url);
			setBg({ image, mode: "image", x: 0, y: 0, zoom: 1 });
			setStatus("");
		};
		image.onerror = () => {
			URL.revokeObjectURL(url);
			setStatus("Couldn't read that image.");
		};
		image.src = url;
	};

	const [w, h] = SIZES[size]!;
	const previewScale = 640 / Math.max(w, h);
	const pw = Math.round(w * previewScale);
	const ph = Math.round(h * previewScale);

	React.useEffect(() => {
		const frame = requestAnimationFrame(() => {
			if (canvasRef.current) renderScene(canvasRef.current, { mesh: cfg, background, layers: [...layers, ...dotLayers] }, pw, ph, seed);
		});
		return () => cancelAnimationFrame(frame);
	}, [cfg, background, layers, dotLayers, pw, ph, seed]);

	const applyPalette = (name: string) => {
		// "Random" rolls new colors. Ignore anything that isn't a palette: the picker can report no value.
		const colors = name === "Random" ? randomColors(5) : allPalettes[name];
		if (!colors) return;
		setPalette(name);
		const s = Math.floor(Math.random() * 1e6);
		setSeed(s);
		setCfg((c) => ({ ...randomMesh(colors, s, c.points.length), grain: c.grain, softness: c.softness }));
	};

	// the gradient as it was before each randomize, newest last
	const [history, setHistory] = React.useState<MeshConfig[]>([]);
	const randomize = (next: MeshConfig) => {
		setHistory((h) => [...h.slice(-19), cfg]);
		setCfg(next);
	};

	// new colors, same points
	const randomizeColors = () => {
		const colors = randomColors();
		const offset = Math.floor(Math.random() * colors.length);
		randomize({
			...cfg,
			background: colors[Math.floor(Math.random() * colors.length)]!,
			points: cfg.points.map((p, i) => ({ ...p, color: colors[(i + offset) % colors.length]! })),
		});
	};

	// new number of points, positions and sizes, same colors
	const randomizePoints = () => {
		const colors = Array.from(new Set(cfg.points.map((p) => p.color))).sort(() => Math.random() - 0.5);
		const min = Math.max(3, colors.length); // every color stays in use
		const count = min + Math.floor(Math.random() * (Math.max(0, 8 - min) + 1));
		const { points } = randomMesh(colors, Math.floor(Math.random() * 1e6), count);
		randomize({ ...cfg, points: points.map((p, i) => ({ ...p, color: colors[i % colors.length]! })) });
	};

	const undo = () => {
		setCfg(history[history.length - 1]!);
		setHistory((h) => h.slice(0, -1));
	};

	const { dialog, prompt } = useDialogs();

	const savePalette = async () => {
		const key = (await prompt({ title: "Save palette", field: { label: "Palette name", value: "" }, action: "Save" }))?.trim();
		if (!key) return;
		if (key === "Random" || key in PALETTES) {
			setStatus(`"${key}" is a built-in palette. Pick another name.`);
			return;
		}
		const colors = Array.from(new Set([...cfg.points.map((p) => p.color), cfg.background]));
		try {
			setSaved(await callPalettes({ action: "save", name: key, colors }));
			setPalette(key);
			setStatus(`Saved palette "${key}".`);
		} catch (err) {
			setStatus(err instanceof Error ? err.message : "Couldn't save palette");
		}
	};

	const deletePalette = async () => {
		if (!(palette in saved)) return;
		try {
			setSaved(await callPalettes({ action: "delete", name: palette }));
			setStatus(`Deleted palette "${palette}".`);
			setPalette("Forest");
		} catch (err) {
			setStatus(err instanceof Error ? err.message : "Couldn't delete palette");
		}
	};

	const posFromEvent = (e: React.PointerEvent) => {
		const r = canvasRef.current!.getBoundingClientRect();
		return {
			x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
			y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
		};
	};

	// Drawing adds strokes to the selected layer's shape, in a 100×100 box
	// covering the middle square of the preview.
	const drawPoint = (e: React.PointerEvent) => {
		const r = canvasRef.current!.getBoundingClientRect();
		const side = Math.min(r.width, r.height);
		const x = ((e.clientX - r.left - (r.width - side) / 2) / side) * 100;
		const y = ((e.clientY - r.top - (r.height - side) / 2) / side) * 100;
		return `${x.toFixed(1)} ${y.toFixed(1)}`;
	};
	const setPath = (path: string) =>
		(drawingOn === "dots" ? setDotLayers : setLayers)((all) => all.map((l) => (l.id === drawingId ? { ...l, path } : l)));

	const onDown = (e: React.PointerEvent) => {
		if (drawing) {
			const current = [...layers, ...dotLayers].find((l) => l.id === drawingId)?.path ?? "";
			stroke.current = `${current} M${drawPoint(e)}`.trim();
			(e.target as Element).setPointerCapture(e.pointerId);
			return;
		}
		if (background.mode !== "gradient") return;
		const p = posFromEvent(e);
		let best = -1;
		let bestD = 0.08;
		cfg.points.forEach((pt, i) => {
			const d = Math.hypot(pt.x - p.x, pt.y - p.y);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		});
		if (best >= 0) {
			dragging.current = best;
			(e.target as Element).setPointerCapture(e.pointerId);
		}
	};
	const onMove = (e: React.PointerEvent) => {
		if (stroke.current !== null) {
			stroke.current += ` L${drawPoint(e)}`;
			setPath(stroke.current);
			return;
		}
		if (dragging.current === null) return;
		const p = posFromEvent(e);
		const i = dragging.current;
		setCfg((c) => ({ ...c, points: c.points.map((pt, j) => (j === i ? { ...pt, ...p } : pt)) }));
	};
	const onUp = () => {
		dragging.current = null;
		stroke.current = null;
	};

	const updatePoint = (i: number, patch: Partial<MeshConfig["points"][number]>) =>
		setCfg((c) => ({ ...c, points: c.points.map((pt, j) => (j === i ? { ...pt, ...patch } : pt)) }));

	const exportFile = async (): Promise<File> => {
		const c = document.createElement("canvas");
		renderScene(c, { mesh: cfg, background, layers: [...layers, ...dotLayers] }, w, h, seed);
		if (format === "jpg") {
			// JPG has no transparency; without this, see-through areas turn black
			const ctx = c.getContext("2d")!;
			ctx.globalCompositeOperation = "destination-over";
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(0, 0, w, h);
		}
		const blob = await new Promise<Blob>((resolve, reject) =>
			c.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed"))), MIME[format], 0.92),
		);
		// a browser that can't write the chosen type (Safari and WebP) returns PNG
		const extension = (Object.keys(MIME) as Format[]).find((f) => MIME[f] === blob.type) ?? "png";
		const base = name.trim().replace(/[^a-z0-9-_]+/gi, "-") || "gradient";
		return new File([blob], `${base}-${seed}.${extension}`, { type: blob.type });
	};

	const download = async () => {
		const file = await exportFile();
		const a = document.createElement("a");
		a.href = URL.createObjectURL(file);
		a.download = file.name;
		a.click();
		URL.revokeObjectURL(a.href);
	};

	const save = async () => {
		setBusy(true);
		setStatus("Saving…");
		try {
			const form = new FormData();
			form.append("file", await exportFile());
			form.append("alt", alt);
			form.append("width", String(w));
			form.append("height", String(h));
			const res = await apiFetch("/_emdash/api/media", { method: "POST", body: form });
			if (!res.ok) {
				const body = await res.json().catch(() => null);
				throw new Error(body?.error?.message ?? `Upload failed (${res.status})`);
			}
			const body = await res.json();
			const item = (body?.data?.item ?? body?.item) as SavedMediaItem | undefined;
			if (onSaved && item) {
				onSaved({ ...item, alt: item.alt || alt, width: item.width ?? w, height: item.height ?? h });
				setStatus("Saved and applied.");
			} else {
				setStatus("Saved to the media library. Pick it as the featured image in any post.");
			}
		} catch (err) {
			setStatus(err instanceof Error ? err.message : "Upload failed");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div style={{ padding: onSaved ? 0 : 24, maxWidth: 1200 }}>
			{dialog}
			{!onSaved && (
				<>
					<div style={{ marginBottom: 4 }}>
						<Text variant="heading1" as="h1">Image Studio</Text>
					</div>
					<div style={{ marginBottom: 20 }}>
						<Text variant="secondary">
						Design a featured image: a gradient, color or photo background with optional line and dot patterns on top.
					</Text>
					</div>
				</>
			)}
			{/* The preview follows the scroll only while the settings sit beside it. Stacked
			    (narrower than preview + 32 gap + 300 settings), it would cover them. */}
			<style>{`.mg-preview { position: relative } @container (min-width: ${pw + 332}px) { .mg-preview { position: sticky; top: 16px } }`}</style>
			<div style={{ containerType: "inline-size" }}>
			<div style={{ display: "flex", gap: 32, flexWrap: "wrap", alignItems: "flex-start" }}>
				<div className="mg-preview" style={{ width: pw, maxWidth: "100%" }}>
					<canvas
						ref={canvasRef}
						width={pw}
						height={ph}
						style={{
							display: "block",
							width: "100%",
							aspectRatio: `${w} / ${h}`,
							borderRadius: 16,
							background: CHECKERBOARD,
							touchAction: "none",
							cursor: drawing ? "crosshair" : background.mode === "gradient" ? "grab" : "default",
						}}
						onPointerDown={onDown}
						onPointerMove={onMove}
						onPointerUp={onUp}
						onPointerCancel={onUp}
					/>
					{drawing && (
						// same 100×100 box the pointer is mapped into
						<svg viewBox="0 0 100 100" aria-hidden="true"
							style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", background: "#0008", borderRadius: 16 }}>
							<rect width="100" height="100" fill="none" stroke="#fff8" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
							<path d={[...layers, ...dotLayers].find((l) => l.id === drawingId)?.path ?? ""} fill="none" stroke="#fff" strokeWidth="2"
								strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
						</svg>
					)}
				</div>
				<div style={{ ...stack, flex: 1, minWidth: 300 }}>
					<Select label="Size" value={size} options={Object.fromEntries(Object.keys(SIZES).map((k) => [k, k]))} onChange={setSize} />
					<Section title="Background" defaultOpen>
						<Select label="Type" value={background.mode}
							options={{ gradient: "Mesh gradient", solid: "Solid color", image: "Image", transparent: "Transparent" }}
							onChange={(mode) => setBg({ mode })} />
						{background.mode === "gradient" && (
							<>
								<Select label="Palette" value={palette} options={Object.fromEntries(["Random", ...Object.keys(allPalettes)].map((k) => [k, k]))}
									onChange={applyPalette} />
								<div style={row}>
									<Button type="button" variant="secondary" icon={FloppyDiskIcon} onClick={savePalette}>Save palette</Button>
									{palette in saved && (
										<Button type="button" variant="secondary-destructive" icon={TrashIcon} onClick={deletePalette}>Delete palette</Button>
									)}
								</div>
								<Slider label="Grain" min={0} max={0.4} step={0.01} value={cfg.grain} onChange={(grain) => setCfg((c) => ({ ...c, grain }))} />
								<Slider label="Softness" min={0} max={1} step={0.01} value={cfg.softness} onChange={(softness) => setCfg((c) => ({ ...c, softness }))} />
								<div style={row}>
									<Button type="button" variant="secondary" icon={PaletteIcon} onClick={randomizeColors}>Randomize colors</Button>
									<Button type="button" variant="secondary" icon={ShuffleIcon} onClick={randomizePoints}>Randomize points</Button>
									{history.length > 0 && (
										<Button type="button" variant="ghost" icon={ArrowCounterClockwiseIcon} onClick={undo}>Undo randomize</Button>
									)}
								</div>
								<div style={{ display: "grid", gap: 8 }}>
									<FieldLabel>Colors</FieldLabel>
									<div style={row}>
										<Color label="Base" value={cfg.background} onChange={(color) => setCfg((c) => ({ ...c, background: color }))} />
										{cfg.points.map((pt, i) => (
											<input key={i} type="color" aria-label={`Point ${i + 1}`} title={`Point ${i + 1}`} value={pt.color}
												onChange={(e) => updatePoint(i, { color: e.target.value })}
												style={{ width: 36, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--color-kumo-line)", background: "transparent", cursor: "pointer" }} />
										))}
									</div>
								</div>
								<div style={row}>
									<Button type="button" variant="secondary" icon={PlusIcon}
										onClick={() => setCfg((c) => ({ ...c, points: [...c.points, { x: 0.5, y: 0.5, color: allPalettes[palette]?.[0] ?? c.points[0]?.color ?? c.background, radius: 0.5 }] }))}>
										Add point
									</Button>
									<Button type="button" variant="secondary" icon={MinusIcon} disabled={cfg.points.length <= 2}
										onClick={() => setCfg((c) => ({ ...c, points: c.points.slice(0, -1) }))}>
										Remove point
									</Button>
								</div>
							</>
						)}
						{background.mode === "solid" && (
							<Color label="Background color" value={background.color} onChange={(color) => setBg({ color })} />
						)}
						{background.mode === "image" && (
							<>
								<div>
									<Button type="button" variant="secondary" icon={UploadSimpleIcon} onClick={() => imageInput.current?.click()}>
										{background.image ? "Replace image" : "Choose image"}
									</Button>
									<input ref={imageInput} type="file" accept="image/*" hidden
										onChange={(e) => {
											const file = e.target.files?.[0];
											if (file) loadImage(file);
											e.target.value = "";
										}} />
								</div>
								<Select label="Fit" value={background.fit}
									options={{ cover: "Fill the frame", contain: "Show whole image" }}
									onChange={(fit) => setBg({ fit })} />
								<Slider label="Zoom" min={0.2} max={4} step={0.01} value={background.zoom} onChange={(zoom) => setBg({ zoom })} />
								<Slider label="Image position, horizontal" min={-1} max={1} step={0.01} value={background.x} onChange={(x) => setBg({ x })} />
								<Slider label="Image position, vertical" min={-1} max={1} step={0.01} value={background.y} onChange={(y) => setBg({ y })} />
								<Slider label="Tint strength" min={0} max={1} step={0.01} value={background.tintAmount} onChange={(tintAmount) => setBg({ tintAmount })} />
								<div style={{ ...row, gap: 16 }}>
									<Color label="Tint" value={background.tint} onChange={(tint) => setBg({ tint })} />
									<Color label="Behind image" value={background.color} onChange={(color) => setBg({ color })} />
								</div>
							</>
						)}
					</Section>
					<Section title="Line overlay" defaultOpen>
						<LinePanel layers={layers} onChange={setLayers} selected={selected} onSelect={setSelected}
							drawing={drawingOn === "lines"} onDrawing={(on) => setDrawingOn(on ? "lines" : null)} />
					</Section>
					<Section title="Dot overlay">
						<LinePanel kind="dots" layers={dotLayers} onChange={setDotLayers} selected={selectedDot} onSelect={setSelectedDot}
							drawing={drawingOn === "dots"} onDrawing={(on) => setDrawingOn(on ? "dots" : null)} />
					</Section>
					<Input label="File name" value={name} onChange={(e) => setName(e.target.value)} />
					<Select label="Format" value={format} options={FORMATS} onChange={setFormat} />
					{format === "jpg" && background.mode === "transparent" && (
						<Text variant="secondary">JPG can’t be transparent, so see-through areas will be white.</Text>
					)}
					<Input label="Alt text" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Abstract green gradient" />
					<div style={row}>
						<Button type="button" variant="primary" icon={FloppyDiskIcon} disabled={busy} loading={busy} onClick={save}>
							{onSaved ? "Use as image" : "Save to media library"}
						</Button>
						<Button type="button" variant="secondary" icon={DownloadSimpleIcon} onClick={download}>Download</Button>
					</div>
					{status && (
						<div role="status">
							<Text variant="secondary">{status}</Text>
						</div>
					)}
				</div>
			</div>
			</div>
		</div>
	);
}
