import * as React from "react";
import { apiFetch } from "emdash/plugin-utils";
import { Button, Checkbox, InputArea, Select as KumoSelect, Switch, Text } from "@cloudflare/kumo";
import {
	ArrowDownIcon, ArrowUpIcon, ArrowCounterClockwiseIcon, CopyIcon, DiceFiveIcon, FloppyDiskIcon, PencilSimpleIcon, PlusIcon, StarIcon, TrashIcon, XIcon,
} from "@phosphor-icons/react";
import { Color, Section, Select, Slider, row, stack } from "./controls";
import { useDialogs } from "./dialogs";
import { DEFAULT_PATH, LINE_TYPES, PRESETS, newLayer, randomLayer, type LineLayer } from "./lines";

const BLENDS = {
	"source-over": "Normal",
	multiply: "Multiply",
	screen: "Screen",
	overlay: "Overlay",
	"soft-light": "Soft light",
	difference: "Difference",
	"destination-out": "Cut out (see-through)",
} as Record<GlobalCompositeOperation, string>;

const PRESETS_URL = "/_emdash/api/plugins/mesh-gradient/line-presets";

async function callPresets(body?: Record<string, unknown>): Promise<Record<string, Partial<LineLayer>[]>> {
	const res = await apiFetch(PRESETS_URL, body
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

export function LinePanel({ layers, onChange, selected, onSelect, drawing, onDrawing }: {
	layers: LineLayer[];
	onChange: React.Dispatch<React.SetStateAction<LineLayer[]>>;
	selected: string | null;
	onSelect: (id: string | null) => void;
	drawing: boolean;
	onDrawing: (on: boolean) => void;
}) {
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
		callPresets().then(setSaved).catch((err) => setMessage(`Couldn't load saved presets: ${err.message}`));
	}, []);

	const { dialog, confirm, prompt } = useDialogs();

	const savePreset = async () => {
		const name = (await prompt({ title: "Save preset", field: { label: "Preset name", value: picked }, action: "Save" }))?.trim().slice(0, 60);
		if (!name) return;
		if (Object.hasOwn(saved, name) && !(await confirm({ title: "Replace preset?", body: `A preset named "${name}" is already saved.`, action: "Replace", destructive: true }))) return;
		try {
			setSaved(await callPresets({ action: "save", name, layers: layers.map(({ id, ...rest }) => rest) }));
			setPicked(name);
			setMessage(`Saved preset "${name}".`);
		} catch (err) {
			setMessage(`Couldn't save preset: ${err instanceof Error ? err.message : err}`);
		}
	};

	const deletePreset = async () => {
		if (!(await confirm({ title: "Delete preset?", body: `The saved preset "${picked}" will be deleted.`, action: "Delete", destructive: true }))) return;
		try {
			setSaved(await callPresets({ action: "delete", name: picked }));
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
		const fresh = saving ? saved[name]!.map((l) => newLayer(l)) : PRESETS[name]!();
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
		const next = [randomLayer(shape)];
		if (Math.random() < 0.25) next.push(randomLayer({ ...shape, opacity: 0.4, taper: 1, fade: "none", frameOutline: 0 }));
		replace(next, next[next.length - 1]!.id);
	};

	// keeps the layer's colors, and a shape you drew stays your shape
	const randomizeLayer = () => {
		const { id, visible, color, color2, useGradient, blend, path } = layer!;
		const own = layer!.type === "custom" ? { type: "custom" as const, path, repeat: layer!.repeat, shapeSize: 60 + Math.round(Math.random() * 200) } : {};
		const fresh = randomLayer({ ...own, ...shapeOf(layer), id, visible, color, color2, useGradient, blend });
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
	const spaced = type && type !== "contours" && type !== "rays";

	return (
		<div style={stack}>
			{dialog}
			<KumoSelect label={layer?.frame ? "Change the lines in this shape" : "Add lines"} placeholder="Choose a starting point…" value={null} className="w-full"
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
					{Object.keys(PRESETS).map((p) => (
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

			{layers.length === 0 && <Text variant="secondary">No lines yet. Lines are optional.</Text>}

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
								{LINE_TYPES[l.type]}
							</Button>
						</div>
					))}
				</div>
			)}

			{layers.length > 0 && (
				<div style={row}>
					<Button type="button" variant="secondary" icon={PlusIcon}
						onClick={() => add([newLayer(layer?.frame ? { ...shapeOf(layer), frameOutline: 0 } : {})])}>Add layer</Button>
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
						<Select label="Pattern" value={layer.type} options={LINE_TYPES} onChange={(v) => { set("type", v); onDrawing(false); }} />

						{(type === "waves" || type === "zigzag") && (
							<>
								{slider("amplitude", "Wave height", 0, 200)}
								{slider("wavelength", "Wave length", 20, 800)}
								{slider("phaseShift", "Shift per line", -180, 180)}
							</>
						)}
						{type === "rings" && (
							<>
								{slider("sides", "Sides (below 3 = circle)", 0, 12)}
								{layer.sides >= 3 && slider("star", "Star points", 0, 0.8, 0.01)}
								{slider("ringTwist", "Twist per ring", -30, 30, 0.5)}
							</>
						)}
						{type === "rays" && (
							<>
								{slider("rayCount", "Number of rays", 2, 360)}
								{slider("innerRadius", "Center hole", 0, 500)}
							</>
						)}
						{type === "spiral" && (
							<>
								{slider("arms", "Arms", 1, 16)}
								{slider("innerRadius", "Center hole", 0, 500)}
							</>
						)}
						{type === "contours" && (
							<>
								{slider("levels", "Number of lines", 1, 40)}
								{slider("noiseSize", "Blob size", 60, 800)}
							</>
						)}
						{type === "custom" && (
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

						{spaced && slider("spacing", "Spacing (smaller = denser)", 4, 200)}
						{spaced && !(type === "custom" && layer.repeat === "tile") && slider("spacingGrowth", "Spacing progression", -0.9, 0.9, 0.05)}
						{type === "contours" && (
							<Button type="button" variant="secondary" icon={DiceFiveIcon}
								onClick={() => set("seed", Math.floor(Math.random() * 1e6))}>New random shape</Button>
						)}
					</Section>

					<Section title="Inside a shape" defaultOpen>
						<Switch label="Keep lines inside a shape" checked={layer.frame} onCheckedChange={(on) => set("frame", on)} />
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

					<Section title="Line style" defaultOpen>
						{slider("width", "Width", 0.25, 80, 0.25)}
						{slider("opacity", "Opacity", 0, 1, 0.01)}
						<div style={row}>
							<Color label="Color" value={layer.color} onChange={(v) => set("color", v)} />
							<Switch label="Gradient" checked={layer.useGradient} onCheckedChange={(on) => set("useGradient", on)} />
							{layer.useGradient && <Color label="End color" value={layer.color2} onChange={(v) => set("color2", v)} />}
						</div>
						{layer.useGradient && slider("gradientAngle", "Gradient angle", 0, 360)}
						<Select label="Blend" value={layer.blend} options={BLENDS} onChange={(v) => set("blend", v)} />
						<Select label="Line ends" value={layer.cap} options={{ round: "Round", butt: "Flat", square: "Square" }} onChange={(v) => set("cap", v)} />
						{slider("gap", "Dash gap (0 = solid)", 0, 80)}
						{layer.gap > 0 && slider("dash", "Dash length (0 = dots with round ends)", 0, 80)}
						{slider("glow", "Glow", 0, 30, 0.5)}
					</Section>

					<Section title="Position & repeat">
						{slider("angle", "Rotation", -180, 180)}
						{slider("x", "Move horizontally", -0.5, 0.5, 0.01)}
						{slider("y", "Move vertically", -0.5, 0.5, 0.01)}
						{slider("copies", "Rotated copies (makes grids & lattices)", 1, 12)}
						{layer.copies > 1 && slider("copyAngle", "Angle between copies", 1, 180)}
					</Section>

					<Section title="Distortion">
						{slider("bend", "Bend", 0, 200)}
						{layer.bend > 0 && slider("bendSize", "Bend size", 50, 1500)}
						{slider("turbulence", "Turbulence", 0, 300)}
						{layer.turbulence > 0 && slider("turbulenceSize", "Turbulence size", 50, 1000)}
						{slider("swirl", "Swirl", -360, 360)}
						<Button type="button" variant="secondary" icon={DiceFiveIcon} onClick={() => set("seed", Math.floor(Math.random() * 1e6))}>Reshuffle distortion</Button>
					</Section>

					<Section title="Thickness ramp & fade">
						{slider("taper", "Far-end width (1 = even)", 0, 6, 0.02)}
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
