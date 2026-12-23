import * as React from "react";
import { Button, Banner } from "@cloudflare/kumo";
import { MagicWandIcon, TrashIcon, UploadSimpleIcon, XIcon } from "@phosphor-icons/react";
import { apiFetch } from "emdash/plugin-utils";
import { GradientStudio, type SavedMediaItem } from "./GradientStudio";

interface ImageValue {
	id?: string;
	provider?: string;
	src?: string;
	previewUrl?: string;
	alt?: string;
	width?: number;
	height?: number;
	filename?: string;
	mimeType?: string;
	meta?: Record<string, unknown>;
	[k: string]: unknown;
}

interface Props {
	value: unknown;
	onChange: (value: unknown) => void;
	label: string;
	id: string;
	required?: boolean;
}

function previewUrl(v: ImageValue | undefined): string | undefined {
	if (!v) return undefined;
	if (v.previewUrl || v.src) return (v.previewUrl || v.src) as string;
	const key = typeof v.meta?.storageKey === "string" ? v.meta.storageKey : v.id;
	return key ? `/_emdash/api/media/file/${key}` : undefined;
}

/**
 * Image field widget: shows the current image and lets editors generate a
 * mesh gradient, upload their own file, or clear the field.
 */
export function GradientImageField({ value, onChange, label, id, required }: Props) {
	const current: ImageValue | undefined =
		typeof value === "string" && value ? { src: value } : (value as ImageValue | null) || undefined;
	const [open, setOpen] = React.useState(false);
	const [error, setError] = React.useState("");
	const fileRef = React.useRef<HTMLInputElement>(null);

	const apply = (item: SavedMediaItem) => {
		const local = !item.provider || item.provider === "local";
		onChange({
			id: item.id,
			provider: item.provider ?? "local",
			src: local ? undefined : item.url,
			alt: item.alt ?? "",
			width: item.width,
			height: item.height,
			filename: item.filename,
			mimeType: item.mimeType,
			meta: local ? { ...item.meta, storageKey: item.storageKey } : item.meta,
		});
		setOpen(false);
	};

	const upload = async (file: File) => {
		setError("");
		try {
			const form = new FormData();
			form.append("file", file);
			const res = await apiFetch("/_emdash/api/media", { method: "POST", body: form });
			const body = await res.json().catch(() => null);
			if (!res.ok) throw new Error(body?.error?.message ?? `Upload failed (${res.status})`);
			apply(body?.data?.item ?? body?.item);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Upload failed");
		}
	};

	const url = previewUrl(current);

	return (
		<div id={id} style={{ display: "grid", gap: 10 }}>
			<div className="text-base font-medium text-kumo-default">
				{label}
				{required ? " *" : ""}
			</div>
			{url && (
				<img
					src={url}
					alt={current?.alt ?? ""}
					style={{ maxWidth: 360, width: "100%", borderRadius: 12, display: "block" }}
				/>
			)}
			<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
				<Button type="button" variant="secondary" icon={open ? XIcon : MagicWandIcon} onClick={() => setOpen((o) => !o)}>
					{open ? "Close generator" : url ? "Regenerate gradient" : "Generate gradient"}
				</Button>
				<Button type="button" variant="secondary" icon={UploadSimpleIcon} onClick={() => fileRef.current?.click()}>
					Upload image
				</Button>
				{url && (
					<Button type="button" variant="secondary-destructive" icon={TrashIcon} onClick={() => onChange(null)}>
						Remove
					</Button>
				)}
				<input
					ref={fileRef}
					type="file"
					accept="image/*"
					hidden
					onChange={(e) => {
						const f = e.target.files?.[0];
						if (f) void upload(f);
						e.target.value = "";
					}}
				/>
			</div>
			{error && <Banner role="alert" variant="error" description={error} />}
			{open && (
				<div style={{ border: "1px solid var(--color-kumo-line)", borderRadius: 12, padding: 16 }}>
					<GradientStudio onSaved={apply} initialAlt={current?.alt ?? ""} />
				</div>
			)}
		</div>
	);
}
