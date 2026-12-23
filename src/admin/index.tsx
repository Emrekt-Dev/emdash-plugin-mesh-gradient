import type { PluginAdminExports } from "emdash";
import { GradientImageField } from "./GradientImageField";
import { GradientStudio } from "./GradientStudio";

export const pages: PluginAdminExports["pages"] = {
	"/": GradientStudio,
};

// Use on an image field with `"widget": "image-studio:image"`.
export const fields = {
	image: GradientImageField,
};
