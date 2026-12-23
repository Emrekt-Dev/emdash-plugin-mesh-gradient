import type { PluginAdminExports } from "emdash";
import { GradientImageField } from "./GradientImageField";
import { GradientStudio } from "./GradientStudio";

export const pages: PluginAdminExports["pages"] = {
	"/studio": GradientStudio,
};

// Use on an image field with `"widget": "mesh-gradient:image"`.
export const fields = {
	image: GradientImageField,
};
