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

The page is live at **https://sauddd717.github.io/riqb/**. [`../.github/workflows/pages.yml`](../.github/workflows/pages.yml) deploys this
folder to GitHub Pages on every push to `main` that changes it (or by hand: *Actions → Landing page → Run
workflow*). It first checks that every asset the page references exists.

The canonical link, `og:url`, `og:image` and `twitter:image` hold absolute URLs on that address, because link
previews on LinkedIn, X and WhatsApp need them. If you move to a custom domain such as `riqb.sa`, add it under
*Settings → Pages → Custom domain* and update those four URLs.

Cloudflare Pages works too, also free: *Workers & Pages → Create → Pages → Connect to Git*, leave the build
command empty and set the output directory to `site`.

## Updating the screenshots

`assets/dashboard-en.webp` and `assets/dashboard-ar.webp` are the top 1440 × 1100 pixels of
`docs/screenshots/overview.png` and `docs/screenshots/ar/overview.png`, saved as WebP at quality 82.
