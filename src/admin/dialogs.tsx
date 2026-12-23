/**
 * Kumo stand-ins for window.confirm and window.prompt, which ignore the admin's
 * theme. Call `confirm` / `prompt` and render `dialog` once in the component.
 */
import * as React from "react";
import { Input, LayerDialog, Text } from "@cloudflare/kumo";

interface Ask {
	title: string;
	body?: string;
	action: string;
	destructive?: boolean;
	/** Set to ask for text: the field's label and starting value. */
	field?: { label: string; value: string };
}

export function useDialogs() {
	const [ask, setAsk] = React.useState<(Ask & { done: (answer: string | null) => void }) | null>(null);
	const [open, setOpen] = React.useState(false);
	const [value, setValue] = React.useState("");

	const show = (options: Ask) =>
		new Promise<string | null>((done) => {
			setValue(options.field?.value ?? "");
			setAsk({ ...options, done });
			setOpen(true);
		});
	// `ask` is kept after closing so the dialog does not empty while it animates out.
	const close = (answer: string | null) => {
		setOpen(false);
		ask?.done(answer);
	};

	const Dialog = ask?.field ? LayerDialog.Root : LayerDialog.Alert;
	const dialog = (
		<Dialog open={open} onOpenChange={(next: boolean) => !next && close(null)}>
			<LayerDialog.Content size="sm">
				<LayerDialog.Title>{ask?.title}</LayerDialog.Title>
				<LayerDialog.Body>
					{ask?.field ? (
						<Input
							label={ask.field.label}
							value={value}
							maxLength={60}
							className="w-full"
							onChange={(e) => setValue(e.target.value)}
							onKeyDown={(e) => {
								if (e.key !== "Enter") return;
								e.preventDefault();
								e.stopPropagation();
								close(value);
							}}
						/>
					) : (
						<Text>{ask?.body}</Text>
					)}
				</LayerDialog.Body>
				<LayerDialog.Actions dismissLabel="Cancel">
					<LayerDialog.Action variant={ask?.destructive ? "destructive" : "primary"} onClick={() => close(value)}>
						{ask?.action}
					</LayerDialog.Action>
				</LayerDialog.Actions>
			</LayerDialog.Content>
		</Dialog>
	);

	return {
		dialog,
		confirm: async (options: Omit<Ask, "field">) => (await show(options)) !== null,
		prompt: (options: Ask & { field: { label: string; value: string } }) => show(options),
	};
}
