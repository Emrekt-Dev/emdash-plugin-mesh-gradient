/**
 * Image Studio — native EmDash plugin.
 * Adds an admin page where editors design a mesh gradient and save it
 * straight to the media library, ready to pick as a featured image.
 */
import { definePlugin } from "emdash";

const ID = "image-studio";
const DISPLAY_NAME = "Image Studio";
const VERSION = "0.1.2";
const ADMIN_ENTRY = "emdash-plugin-mesh-gradient/admin";
const PALETTES_KEY = "state:palettes";
const LINE_PRESETS_KEY = "state:line-presets";
const DOT_PRESETS_KEY = "state:dot-presets";
const PAGES = [{ path: "/", label: "Image Studio", icon: "image" }];

/** Saved overlay presets. GET -> { presets }, POST { action: "save", name, layers } | { action: "delete", name } */
function presetRoute(key) {
	return {
		permission: "media:upload",
		handler: async (ctx) => {
			const load = async () => (await ctx.kv.get(key)) ?? {};
			const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
			if (ctx.request.method !== "POST") return { presets: await load() };

			const name = typeof input.name === "string" ? input.name.trim().slice(0, 60) : "";
			if (!name || name === "__proto__") return { error: "INVALID_NAME" };
			const presets = await load();
			if (input.action === "delete") {
				delete presets[name];
			} else if (input.action === "save") {
				const { layers } = input;
				const valid = Array.isArray(layers) && layers.length > 0 && layers.length <= 20 &&
					layers.every((l) => l && typeof l === "object" && !Array.isArray(l));
				if (!valid) return { error: "INVALID_LAYERS" };
				// long hand-drawn paths are the only thing that can get big
				if (JSON.stringify(layers).length > 100_000) return { error: "PRESET_TOO_LARGE" };
				presets[name] = layers;
			} else {
				return { error: "INVALID_ACTION" };
			}
			await ctx.kv.set(key, presets);
			return { presets };
		},
	};
}

/** @returns {import("emdash").PluginDescriptor} */
export function meshGradientPlugin() {
	return {
		id: ID,
		displayName: DISPLAY_NAME,
		version: VERSION,
		format: "native",
		entrypoint: "emdash-plugin-mesh-gradient",
		adminEntry: ADMIN_ENTRY,
		adminPages: PAGES,
	};
}

export function createPlugin() {
	return definePlugin({
		id: ID,
		displayName: DISPLAY_NAME,
		description: "Create featured images with gradient, color or photo backgrounds and line and dot overlays, and save them to the EmDash media library.",
		version: VERSION,
		admin: { entry: ADMIN_ENTRY, pages: PAGES },
		routes: {
			// GET -> { palettes }, POST { action: "save", name, colors } | { action: "delete", name }
			palettes: {
				permission: "media:upload",
				handler: async (ctx) => {
					const load = async () => (await ctx.kv.get(PALETTES_KEY)) ?? {};
					const input = ctx.input && typeof ctx.input === "object" ? ctx.input : {};
					if (ctx.request.method !== "POST") return { palettes: await load() };

					const name = typeof input.name === "string" ? input.name.trim().slice(0, 60) : "";
					if (!name || name === "__proto__") return { error: "INVALID_NAME" };
					const palettes = await load();
					if (input.action === "delete") {
						delete palettes[name];
					} else if (input.action === "save") {
						const colors = Array.isArray(input.colors)
							? input.colors.filter((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 12)
							: [];
						if (colors.length < 2) return { error: "INVALID_COLORS" };
						palettes[name] = colors;
					} else {
						return { error: "INVALID_ACTION" };
					}
					await ctx.kv.set(PALETTES_KEY, palettes);
					return { palettes };
				},
			},
			"line-presets": presetRoute(LINE_PRESETS_KEY),
			"dot-presets": presetRoute(DOT_PRESETS_KEY),
		},
	});
}

export default createPlugin;
