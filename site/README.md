# RIQB landing page

A single static page (`index.html`) with no build step and no third-party requests: fonts, images and icons are
all in [`assets/`](assets/). Arabic is the default; visitors whose browser asks for another language get English,
and the choice is remembered. `?lang=ar` or `?lang=en` forces a language.

## Preview locally

```powershell
python -m http.server 4173 --directory site
```

Then open http://127.0.0.1:4173.

## Publishing

The page is live at **https://riqb.pages.dev/** on Cloudflare Pages (free plan). The Cloudflare project `riqb` is connected
to this repository: every push to `main` publishes this folder, and pull requests get preview URLs. Its settings
are *Framework preset: None*, an empty build command, and *Build output directory: `site`*. CI checks that every
asset the page references exists.

The canonical link, `og:url`, `og:image` and `twitter:image` hold absolute URLs on that address, because link
previews on LinkedIn, X and WhatsApp need them. To move to a custom domain such as `riqb.io`, add it under the
project's *Custom domains* in Cloudflare and update those four URLs.

## Updating the screenshots

The screenshots are captured at 2x pixel density so they stay sharp on phones and high-resolution
screens:

| File | Page | Viewport (CSS px) |
| --- | --- | --- |
| `assets/dashboard-ar.webp`, `assets/dashboard-en.webp` | Overview | 1440 × 1100 |
| `assets/dashboard-ar-mobile.webp`, `assets/dashboard-en-mobile.webp` | Overview, phone layout (shown below 600 px) | 390 × 750 |
| `assets/services-ar.webp` | Services | 1180 × 900 |

[`../scripts/capture-screenshots.mjs`](../scripts/capture-screenshots.mjs) takes all five through headless
Chrome (the steps are at the top of the script). Convert each PNG to WebP at quality 80, for example with
Pillow: `Image.open(png).convert("RGB").save(webp, "WEBP", quality=80, method=6)`, and keep the `width` and
`height` attributes in `index.html` equal to the image size. Raise the `?v=` number on the image links when you replace a file, so browsers
and Cloudflare fetch the new copy instead of a cached one.

## Other files

- `_headers`: security headers and caching for Cloudflare Pages.
- `404.html`: served by Cloudflare Pages for unknown paths.
- `robots.txt` and `sitemap.xml`: for search engines.
