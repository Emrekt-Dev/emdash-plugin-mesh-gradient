import * as React from "react";
import { apiFetch } from "emdash/plugin-utils";
import { Button, Checkbox, InputArea, Select as KumoSelect, Switch, Text } from "@cloudflare/kumo";
import {
	ArrowDownIcon, ArrowUpIcon, ArrowCounterClockwiseIcon, CopyIcon, DiceFiveIcon, FloppyDiskIcon, PencilSimpleIcon, PlusIcon, StarIcon, TrashIcon, XIcon,
} from "@phosphor-icons/react";
import { Color, Section, Select, Slider, row, stack } from "./controls";
import { useDialogs } from "./dialogs";
import {
	DEFAULT_PATH, DOT_PRESETS, DOT_SHAPES, DOT_TYPES, LINE_TYPES, PRESETS, newDotLayer, newLayer, randomDotLayer, randomLayer, type LineLayer,
} from "./lines";

const BLENDS = {
	"source-over": "Normal",
	multiply: "Multiply",
	screen: "Screen",
	overlay: "Overlay",
	"soft-light": "Soft light",
	difference: "Difference",
	"destination-out": "Cut out (see-through)",
} as Record<GlobalCompositeOperation, string>;

// what differs between the line overlay and the dot overlay
const KINDS = {
	lines: { noun: "lines", route: "line-presets", types: LINE_TYPES, presets: PRESETS, create: newLayer, random: randomLayer, custom: "custom" },
	dots: { noun: "dots", route: "dot-presets", types: DOT_TYPES, presets: DOT_PRESETS, create: newDotLayer, random: randomDotLayer, custom: "dotCustom" },
} as const;

async function callPresets(route: string, body?: Record<string, unknown>): Promise<Record<string, Partial<LineLayer>[]>> {
	const url = `/_emdash/api/plugins/image-studio/${route}`;
	const res = await apiFetch(url, body
		? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
		: undefined);
	const json = await res.json().catch(() => null);
	const data = json?.data ?? json;
	if (!res.ok || data?.error) {
		const error = data?.error ?? json?.error;
		throw new Error(error?.message ?? error ?? `Request failed (${res.status})`);
	}
	return data?.presets ?? {};
}

export function LinePanel({ kind = "lines", layers, onChange, selected, onSelect, drawing, onDrawing }: {
	kind?: keyof typeof KINDS;
	layers: LineLayer[];
	onChange: React.Dispatch<React.SetStateAction<LineLayer[]>>;
	selected: string | null;
	onSelect: (id: string | null) => void;
	drawing: boolean;
	onDrawing: (on: boolean) => void;
}) {
	const { noun, route, types, presets, create, random, custom } = KINDS[kind];
	const dots = kind === "dots";
	const index = layers.findIndex((l) => l.id === selected);
	const layer = layers[index];
	const set = <K extends keyof LineLayer>(key: K, value: LineLayer[K]) =>
		onChange((all) => all.map((l) => (l.id === selected ? { ...l, [key]: value } : l)));

	const slider = (key: keyof LineLayer, label: string, min: number, max: number, step = 1) => (
		<Slider label={label} min={min} max={max} step={step} value={layer![key] as number} onChange={(v) => set(key, v as never)} />
	);

	const add = (items: LineLayer[]) => {
		onChange((all) => [...all, ...items]);
		onSelect(items[0]!.id);
		onDrawing(false);
	};

	const move = (by: number) =>
		onChange((all) => {
			const next = [...all];
			const [item] = next.splice(index, 1);
			next.splice(index + by, 0, item!);
			return next;
		});

	const [saved, setSaved] = React.useState<Record<string, Partial<LineLayer>[]>>({});
	const [picked, setPicked] = React.useState(""); // saved preset last used
	const [message, setMessage] = React.useState("");
	React.useEffect(() => {
		callPresets(route).then(setSaved).catch((err) => setMessage(`Couldn't load saved presets: ${err.message}`));
	}, [route]);

	const { dialog, confirm, prompt } = useDialogs();

	const savePreset = async () => {
		const name = (await prompt({ title: "Save preset", field: { label: "Preset name", value: picked }, action: "Save" }))?.trim().slice(0, 60);
		if (!name) return;
		if (Object.hasOwn(saved, name) && !(await confirm({ title: "Replace preset?", body: `A preset named "${name}" is already saved.`, action: "Replace", destructive: true }))) return;
		try {
			setSaved(await callPresets(route, { action: "save", name, layers: layers.map(({ id, ...rest }) => rest) }));
			setPicked(name);
			setMessage(`Saved preset "${name}".`);
		} catch (err) {
			setMessage(`Couldn't save preset: ${err instanceof Error ? err.message : err}`);
		}
	};

	const deletePreset = async () => {
		if (!(await confirm({ title: "Delete preset?", body: `The saved preset "${picked}" will be deleted.`, action: "Delete", destructive: true }))) return;
		try {
			setSaved(await callPresets(route, { action: "delete", name: picked }));
			setPicked("");
			setMessage(`Deleted preset "${picked}".`);
		} catch (err) {
			setMessage(`Couldn't delete preset: ${err instanceof Error ? err.message : err}`);
		}
	};

	// the containing shape survives randomizing and can be shared between layers
	const shapeOf = (l: LineLayer | undefined): Partial<LineLayer> => {
		if (!l) return {};
		const { frame, frameSides, frameSize, frameRotation, frameX, frameY, frameOutline } = l;
		return { frame, frameSides, frameSize, frameRotation, frameX, frameY, frameOutline };
	};
	const sameShape = (a: LineLayer, b: LineLayer) =>
		a.frame && b.frame && a.frameSides === b.frameSides && a.frameSize === b.frameSize &&
		a.frameRotation === b.frameRotation && a.frameX === b.frameX && a.frameY === b.frameY;
	const applyShapeToAll = () => onChange((all) => all.map((l) => ({ ...l, ...shapeOf(layer) })));

	// what the lines were before each replacement, newest last
	const [history, setHistory] = React.useState<LineLayer[][]>([]);
	const replace = (next: LineLayer[], select: string) => {
		setHistory((h) => [...h.slice(-19), layers]);
		onChange(next);
		onSelect(select);
		onDrawing(false);
	};

	const choose = (value: string) => {
		const name = value.slice(value.indexOf(":") + 1);
		setMessage("");
		const saving = value.startsWith("saved:");
		if (saving) setPicked(name);
		// newLayer fills in any setting added after a preset was saved
		const fresh = saving ? saved[name]!.map((l) => create(l)) : presets[name]!();
		if (!layer?.frame) {
			add(fresh);
			return;
		}
		// a shape is selected: swap the lines inside it and leave the shape alone
		const inside = layers.filter((l) => sameShape(l, layer));
		const outline = Math.max(...inside.map((l) => l.frameOutline));
		const next = fresh.map((l, i) => ({ ...l, ...shapeOf(layer), frameOutline: i ? 0 : outline }));
		const rest = layers.filter((l) => !inside.includes(l));
		rest.splice(layers.indexOf(inside[0]!), 0, ...next);
		replace(rest, next[0]!.id);
	};

	const randomizeAll = () => {
		const shape = shapeOf(layer?.frame ? layer : layers.find((l) => l.frame));
		const next = [random(shape)];
		if (Math.random() < 0.25) next.push(random({ ...shape, opacity: 0.4, taper: 1, fade: "none", frameOutline: 0 }));
		replace(next, next[next.length - 1]!.id);
	};

	// keeps the layer's colors, and a shape you drew stays your shape
	const randomizeLayer = () => {
		const { id, visible, color, color2, useGradient, blend, path } = layer!;
		const own = layer!.type === custom ? { type: custom, path, repeat: layer!.repeat, shapeSize: 60 + Math.round(Math.random() * 200) } : {};
		const fresh = random({ ...own, ...shapeOf(layer), id, visible, color, color2, useGradient, blend });
		replace(layers.map((l) => (l.id === id ? fresh : l)), id);
	};

	const undo = () => {
		const previous = history[history.length - 1]!;
		setHistory((h) => h.slice(0, -1));
		onChange(previous);
		onSelect(previous[previous.length - 1]?.id ?? null);
		onDrawing(false);
	};

	const type = layer?.type;
	// the pattern a layer is built on, so dots share the line patterns' settings
	const shape = type && ({ dotRings: "rings", dotRays: "rays", dotWaves: "waves", dotContours: "contours", dotCustom: "custom" } as Record<string, string>)[type] || type;
	const along = dots && shape !== type; // dots placed along lines
	const spaced = type && shape !== "contours" && shape !== "rays";

	return (
		<div style={stack}>
			{dialog}
			<KumoSelect label={layer?.frame ? `Change the ${noun} in this shape` : `Add ${noun}`} placeholder="Choose a starting point…" value={null} className="w-full"
				onValueChange={(v) => { if (v) choose(v as string); }}>
				{Object.keys(saved).length > 0 && (
					<KumoSelect.Group>
						<KumoSelect.GroupLabel>Your presets</KumoSelect.GroupLabel>
						{Object.keys(saved).map((p) => (
							<KumoSelect.Option key={p} value={`saved:${p}`}>{p}</KumoSelect.Option>
						))}
					</KumoSelect.Group>
				)}
				<KumoSelect.Group>
					<KumoSelect.GroupLabel>Built in</KumoSelect.GroupLabel>
					{Object.keys(presets).map((p) => (
						<KumoSelect.Option key={p} value={`built:${p}`}>{p}</KumoSelect.Option>
					))}
				</KumoSelect.Group>
			</KumoSelect>

			<div style={row}>
				<Button type="button" variant="secondary" icon={DiceFiveIcon} onClick={randomizeAll}>Randomize</Button>
				{layer && (
					<Button type="button" variant="secondary" icon={DiceFiveIcon} onClick={randomizeLayer}
						title="New shape and style for the selected layer, keeping its colors">Randomize layer</Button>
				)}
				{history.length > 0 && (
					<Button type="button" variant="ghost" icon={ArrowCounterClockwiseIcon} onClick={undo}>Undo</Button>
				)}
			</div>

			<div style={row}>
				<Button type="button" variant="secondary" icon={FloppyDiskIcon} disabled={!layers.length} onClick={savePreset}>Save preset</Button>
				{Object.hasOwn(saved, picked) && (
					<Button type="button" variant="secondary-destructive" icon={TrashIcon} onClick={deletePreset}>Delete preset “{picked}”</Button>
				)}
			</div>
			{message && (
				<div role="status">
					<Text variant="secondary">{message}</Text>
				</div>
			)}

			{layers.length === 0 && <Text variant="secondary">No {noun} yet. {dots ? "Dots" : "Lines"} are optional.</Text>}

			{/* top of the list = top of the image */}
			{layers.length > 0 && (
				<div style={{ display: "grid", gap: 6 }}>
					{[...layers].reverse().map((l) => (
						<div key={l.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
							<Checkbox aria-label="Show layer" checked={l.visible}
								onCheckedChange={(on) => onChange((all) => all.map((x) => (x.id === l.id ? { ...x, visible: on } : x)))} />
							<Button type="button" aria-pressed={l.id === selected} variant={l.id === selected ? "secondary" : "ghost"}
								style={{ flex: 1, justifyContent: "flex-start" }}
								onClick={() => { onSelect(l.id); onDrawing(false); }}>
								<span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: l.color, marginRight: 8 }} />
								{(types as Record<string, string>)[l.type]}
							</Button>
						</div>
					))}
				</div>
			)}

			{layers.length > 0 && (
				<div style={row}>
					<Button type="button" variant="secondary" icon={PlusIcon}
						onClick={() => add([create(layer?.frame ? { ...shapeOf(layer), frameOutline: 0 } : {})])}>Add layer</Button>
					<Button type="button" variant="secondary" shape="square" icon={CopyIcon} aria-label="Duplicate layer" title="Duplicate layer"
						disabled={!layer} onClick={() => add([newLayer({ ...layer, id: newLayer().id })])} />
					<Button type="button" variant="secondary" shape="square" icon={ArrowUpIcon} aria-label="Move layer up" title="Move layer up"
						disabled={!layer || index === layers.length - 1} onClick={() => move(1)} />
					<Button type="button" variant="secondary" shape="square" icon={ArrowDownIcon} aria-label="Move layer down" title="Move layer down"
						disabled={!layer || index === 0} onClick={() => move(-1)} />
					<Button type="button" variant="secondary-destructive" shape="square" icon={TrashIcon} aria-label="Delete layer" title="Delete layer"
						disabled={!layer}
						onClick={() => {
							const rest = layers.filter((l) => l.id !== selected);
							onChange(rest);
							onSelect(rest[rest.length - 1]?.id ?? null);
							onDrawing(false);
						}} />
					<Button type="button" variant="ghost" onClick={() => { onChange([]); onSelect(null); onDrawing(false); }}>Remove all</Button>
				</div>
			)}

			{layer && (
				<div key={layer.id} style={stack}>
					<Section title="Shape" defaultOpen>
						<Select label="Pattern" value={layer.type} options={types as Record<LineLayer["type"], string>} onChange={(v) => { set("type", v); onDrawing(false); }} />

						{(shape === "waves" || shape === "zigzag") && (
							<>
								{slider("amplitude", "Wave height", 0, 200)}
								{slider("wavelength", "Wave length", 20, 800)}
								{slider("phaseShift", "Shift per line", -180, 180)}
							</>
						)}
						{shape === "rings" && (
							<>
								{slider("sides", "Sides (below 3 = circle)", 0, 12)}
								{layer.sides >= 3 && slider("star", "Star points", 0, 0.8, 0.01)}
								{slider("ringTwist", "Twist per ring", -30, 30, 0.5)}
							</>
						)}
						{shape === "rays" && (
							<>
								{slider("rayCount", "Number of rays", 2, 360)}
								{slider("innerRadius", "Center hole", 0, 500)}
							</>
						)}
						{type === "dotSunflower" && slider("innerRadius", "Center hole", 0, 500)}
						{type === "spiral" && (
							<>
								{slider("arms", "Arms", 1, 16)}
								{slider("innerRadius", "Center hole", 0, 500)}
							</>
						)}
						{shape === "contours" && (
							<>
								{slider("levels", "Number of lines", 1, 40)}
								{slider("noiseSize", "Blob size", 60, 800)}
							</>
						)}
						{shape === "custom" && (
							<>
								<div style={row}>
									<Button type="button" variant={drawing ? "primary" : "secondary"} icon={drawing ? XIcon : PencilSimpleIcon}
										onClick={() => onDrawing(!drawing)}>
										{drawing ? "Done drawing" : "Draw on preview"}
									</Button>
									<Button type="button" variant="secondary" icon={TrashIcon} onClick={() => set("path", "")}>Clear</Button>
									<Button type="button" variant="ghost" icon={StarIcon} onClick={() => set("path", DEFAULT_PATH)}>Star example</Button>
								</div>
								<InputArea label="Shape path (SVG path data, 100×100)" rows={3} value={layer.path} className="w-full"
									onChange={(e) => set("path", e.target.value)} />
								<Select label="Repeat" value={layer.repeat}
									options={{ tile: "Tiled grid", nested: "Nested, one inside another", stack: "Stacked across the image" }}
									onChange={(v) => set("repeat", v)} />
								{layer.repeat === "tile" && slider("shapeSize", "Shape size", 20, 600)}
								{layer.repeat === "stack" && slider("shapeSize", "Shape size", 20, 300)}
								{layer.repeat !== "stack" && slider("ringTwist", "Twist per copy", -45, 45, 0.5)}
							</>
						)}

						{spaced && slider("spacing", "Spacing (smaller = denser)", dots ? 8 : 4, 200)}
						{along && slider("along", shape === "rays" || shape === "contours" ? "Dot spacing" : "Dot spacing along the line", 5, 100)}
						{spaced && type !== "dotSunflower" && type !== "dotScatter" && !(shape === "custom" && layer.repeat === "tile") && slider("spacingGrowth", "Spacing progression", -0.9, 0.9, 0.05)}
						{shape === "contours" && (
							<Button type="button" variant="secondary" icon={DiceFiveIcon}
								onClick={() => set("seed", Math.floor(Math.random() * 1e6))}>New random shape</Button>
						)}
					</Section>

					<Section title="Inside a shape" defaultOpen>
						<Switch label={`Keep ${noun} inside a shape`} checked={layer.frame} onCheckedChange={(on) => set("frame", on)} />
						{layer.frame && (
							<>
								{slider("frameSides", "Sides (below 3 = circle)", 0, 12)}
								{slider("frameSize", "Shape size", 0.1, 1.5, 0.01)}
								{slider("frameRotation", "Shape rotation", -180, 180)}
								{slider("frameX", "Shape position, horizontal", -0.5, 0.5, 0.01)}
								{slider("frameY", "Shape position, vertical", -0.5, 0.5, 0.01)}
								{slider("frameOutline", "Outline width (0 = none)", 0, 30, 0.5)}
								{layers.length > 1 && (
									<Button type="button" variant="secondary" icon={CopyIcon} onClick={applyShapeToAll}>Use this shape on all layers</Button>
								)}
							</>
						)}
					</Section>

					<Section title={dots ? "Dot style" : "Line style"} defaultOpen>
						{dots ? slider("width", "Dot size", 1, 80, 0.5) : slider("width", "Width", 0.25, 80, 0.25)}
						{slider("opacity", "Opacity", 0, 1, 0.01)}
						<div style={row}>
							<Color label="Color" value={layer.color} onChange={(v) => set("color", v)} />
							<Switch label="Gradient" checked={layer.useGradient} onCheckedChange={(on) => set("useGradient", on)} />
							{layer.useGradient && <Color label="End color" value={layer.color2} onChange={(v) => set("color2", v)} />}
						</div>
						{layer.useGradient && slider("gradientAngle", "Gradient angle", 0, 360)}
						<Select label="Blend" value={layer.blend} options={BLENDS} onChange={(v) => set("blend", v)} />
						{dots ? (
							<>
								<Select label="Dot shape" value={layer.dotShape} options={DOT_SHAPES} onChange={(v) => set("dotShape", v)} />
								{slider("sizeJitter", "Random dot size", 0, 1, 0.01)}
							</>
						) : (
							<>
								<Select label="Line ends" value={layer.cap} options={{ round: "Round", butt: "Flat", square: "Square" }} onChange={(v) => set("cap", v)} />
								{slider("gap", "Dash gap (0 = solid)", 0, 80)}
								{layer.gap > 0 && slider("dash", "Dash length (0 = dots with round ends)", 0, 80)}
							</>
						)}
						{slider("glow", "Glow", 0, 30, 0.5)}
					</Section>

					<Section title="Position & repeat">
						{slider("angle", "Rotation", -180, 180)}
						{slider("x", "Move horizontally", -0.5, 0.5, 0.01)}
						{slider("y", "Move vertically", -0.5, 0.5, 0.01)}
						{slider("copies", "Rotated copies (makes grids & lattices)", 1, 12)}
						{layer.copies > 1 && slider("copyAngle", "Angle between copies", dots ? 0 : 1, 180)}
						{dots && layer.copies > 1 && slider("copyScale", "Size difference between copies (%)", -20, 20, 0.5)}
					</Section>

					<Section title="Distortion">
						{slider("bend", "Bend", 0, 200)}
						{layer.bend > 0 && slider("bendSize", "Bend size", 50, 1500)}
						{slider("turbulence", "Turbulence", 0, 300)}
						{layer.turbulence > 0 && slider("turbulenceSize", "Turbulence size", 50, 1000)}
						{slider("swirl", "Swirl", -360, 360)}
						<Button type="button" variant="secondary" icon={DiceFiveIcon} onClick={() => set("seed", Math.floor(Math.random() * 1e6))}>Reshuffle distortion</Button>
					</Section>

					<Section title={dots ? "Size ramp & fade" : "Thickness ramp & fade"}>
						{slider("taper", dots ? "Far-end dot size (1 = even)" : "Far-end width (1 = even)", 0, 6, 0.02)}
						{layer.taper !== 1 && slider("taperAngle", "Ramp direction", 0, 360)}
						<Select label="Fade" value={layer.fade}
							options={{ none: "None", linear: "In one direction", edges: "Toward the edges", center: "In the center" }}
							onChange={(v) => set("fade", v)} />
						{layer.fade !== "none" && slider("fadeAmount", "Fade amount", 0, 1, 0.01)}
						{layer.fade === "linear" && slider("fadeAngle", "Fade direction", 0, 360)}
					</Section>
				</div>
			)}
		</div>
	);
}
