# Image Studio

A plugin for [EmDash CMS](https://emdashcms.com). Design featured images with gradient, color or photo backgrounds and line and dot overlays, and save them to the media library.

## Install

These are native EmDash plugins: you add them to your site's code.

```sh
pnpm add github:Emrekt-Dev/emdash-plugin-mesh-gradient
```

Add it to `astro.config.mjs`, then restart and redeploy:

```js
import { meshGradientPlugin } from "emdash-plugin-mesh-gradient";

export default defineConfig({
	integrations: [emdash({ plugins: [meshGradientPlugin()] })],
});
```

## Use

Open **Image Studio** in the admin. To generate an image from inside an entry, give an image field the widget `image-studio:image`.

## License

[MIT](LICENSE)
