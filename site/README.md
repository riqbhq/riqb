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

`assets/dashboard-en.webp` and `assets/dashboard-ar.webp` are the top 1440 × 1100 pixels of
`docs/screenshots/overview.png` and `docs/screenshots/ar/overview.png`, saved as WebP at quality 82.
