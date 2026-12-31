# Daily Page visual identity

Meridian identifies Daily Page. Orchard identifies Activity Forest within Daily Page. The global home link always carries Meridian, including on Forest pages.

## Source artwork

The canonical files are in [public/assets/img](../../public/assets/img/).

| File | Role |
| --- | --- |
| [logo.svg](../../public/assets/img/logo.svg) | Meridian in the header, drawer and development fixtures. Source for all raster sizes. |
| [meridian-16.svg](../../public/assets/img/meridian-16.svg) | Hand-simplified tab icon. It keeps one coast and drops the sparks. |
| [meridian-ink.svg](../../public/assets/img/meridian-ink.svg) | Meridian in one ink on white paper for print. |
| [orchard.svg](../../public/assets/img/orchard.svg) | Orchard beside the localized Activity Forest label on the scene, writing and marked views. |
| [orchard-16.svg](../../public/assets/img/orchard-16.svg) | Small Orchard drawing for the drawer’s 18 px icon slot. |

The two full-color drawings use embedded dark palettes. They follow the color scheme set on the page by the existing theme switcher. Keep the geometry in the SVGs, the navigation dimensions in the current toolbar styles and the wordmark in live text. Images beside a label have empty alternative text. The home link keeps its own accessible name at narrow widths.

## Regenerating icons

Run `npm run brand:icons` from the repository root after editing Meridian. The script uses the existing Sharp dependency. Review and include the resulting PNGs with the source changes. The usual application build serves these checked-in assets without an extra deployment step.

- `meridian-32.png` is the transparent 32 px browser icon.
- `meridian-touch.png` is the opaque 180 px touch icon with an inset for rounded corners.
- `logo-512.png` is the square organization image and the fallback for posts without a shareable banner.

[The icon partial](../../views/partials/_icons.pug) serves the full and minimal layouts. Google document exports use the small SVG directly. The existing public logo paths remain valid. Update the version query in the header, fixtures, schema and social fallback together if those assets need a cache refresh. Use a new icon URL when changing an installed browser icon.
