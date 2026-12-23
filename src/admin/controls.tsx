/**
 * Small wrappers around Kumo, the component library the EmDash admin is built
 * with. Layout uses inline styles: the admin ships precompiled CSS, so new
 * utility classes written here would not exist in it.
 */
import * as React from "react";
import { Collapsible, Input, Select as KumoSelect, Slider as KumoSlider, Surface } from "@cloudflare/kumo";
import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";

export const stack: React.CSSProperties = { display: "grid", gap: 14 };
export const row: React.CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };

export function FieldLabel({ children }: { children: React.ReactNode }) {
	return <span className="text-base font-medium text-kumo-default">{children}</span>;
}

/** Slider with a number box, so values can also be typed (even past the slider's range). */
export function Slider({ label, value, min, max, step = 1, onChange }: {
	label: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	onChange: (value: number) => void;
}) {
	return (
		<div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 80px", gap: "4px 12px", alignItems: "center" }}>
			<span style={{ gridColumn: "1 / -1" }}><FieldLabel>{label}</FieldLabel></span>
			<KumoSlider size="sm" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))}
				getAriaLabel={() => label} onValueChange={(v) => onChange(v as number)} />
			<Input size="sm" type="number" aria-label={`${label} value`} step={step} value={String(value)}
				onChange={(e) => {
					const n = Number(e.target.value);
					if (e.target.value !== "" && Number.isFinite(n)) onChange(n);
				}} />
		</div>
	);
}

export function Select<T extends string>({ label, value, options, onChange }: {
	label: string;
	value: T;
	options: Record<T, string>;
	onChange: (value: T) => void;
}) {
	return (
		<KumoSelect label={label} value={value} items={options} onValueChange={(v) => onChange(v as T)} className="w-full">
			{(Object.entries(options) as [T, string][]).map(([key, text]) => (
				<KumoSelect.Option key={key} value={key}>{text}</KumoSelect.Option>
			))}
		</KumoSelect>
	);
}

/** Kumo has no colour picker, so this is the native one with Kumo's label style. */
export function Color({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
	return (
		<label style={{ display: "inline-flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
			<input type="color" value={value} onChange={(e) => onChange(e.target.value)}
				style={{ width: 36, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--color-kumo-line)", background: "transparent", cursor: "pointer" }} />
			<FieldLabel>{label}</FieldLabel>
		</label>
	);
}

/** Collapsible card. */
export function Section({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
	const [open, setOpen] = React.useState(defaultOpen);
	const Caret = open ? CaretDownIcon : CaretRightIcon;
	return (
		<Surface className="rounded-lg" style={{ padding: 14 }}>
			<Collapsible.Root open={open} onOpenChange={setOpen}>
				<Collapsible.Trigger type="button" className="text-base font-semibold text-kumo-default"
					style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, cursor: "pointer" }}>
					<Caret size={14} weight="bold" />
					{title}
				</Collapsible.Trigger>
				<Collapsible.Panel>
					<div style={{ ...stack, paddingTop: 14 }}>{children}</div>
				</Collapsible.Panel>
			</Collapsible.Root>
		</Surface>
	);
}
