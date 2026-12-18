# RIQB landing page

A single static page (`index.html`) with no build step and no third-party requests: fonts, images and icons are
all in [`assets/`](assets/). Arabic is the default; visitors whose browser asks for another language get English,
and the choice is remembered. `?lang=ar` or `?lang=en` forces a language.

## Preview locally

```powershell
python -m http.server 4173 --directory site
```

Then open http://127.0.0.1:4173.

## Publish for free

**Cloudflare Pages**: *Workers & Pages → Create → Pages → Connect to Git*, pick the repository, leave the build
command empty and set the output directory to `site`. The page is served at `https://<project>.pages.dev`.

**GitHub Pages**: *Settings → Pages → Build and deployment → GitHub Actions*, then add a workflow that uploads the
`site` folder with `actions/upload-pages-artifact` and deploys it with `actions/deploy-pages`.

Before publishing, replace `assets/social-card.png` in `og:image` with an absolute URL
(`https://<your-domain>/assets/social-card.png`): link previews on LinkedIn and X need an absolute address.

## Updating the screenshots

`assets/dashboard-en.webp` and `assets/dashboard-ar.webp` are the top 1440 × 1100 pixels of
`docs/screenshots/overview.png` and `docs/screenshots/ar/overview.png`, saved as WebP at quality 82.
