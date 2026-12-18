# RIQB | رِقب — Brand guide

<img src="riqb-mark.svg" alt="RIQB mark" width="72">

| | |
| --- | --- |
| English name | **RIQB** (always upper case) |
| Arabic name | **رِقب** (with the kasra under the ر) |
| Tagline | **Monitor. Detect. Protect.** · راقب. اكتشف. احمِ. |
| Category | Cloud infrastructure monitoring & website reliability |
| Home | Riyadh, Saudi Arabia |

## Name

رِقب comes from the Arabic root ر-ق-ب, *to watch over, to keep vigil*. The same root gives رقابة (oversight)
and مراقبة (monitoring), and الرقيب, one who watches over. In Latin script the name is written **RIQB** and
pronounced *rikb*.

Write the two names together as `RIQB | رِقب`, or `RIQB (رِقب)` in running English text. In Arabic text write
`رِقب (RIQB)`. Never translate the name or write it as "Riqb", "RiQB" or "Rqb".

## Logo

| Asset | File | Use |
| --- | --- | --- |
| Mark | [`riqb-mark.svg`](riqb-mark.svg) | On navy or dark backgrounds, next to the wordmark |
| App icon | [`riqb-app-icon.svg`](riqb-app-icon.svg) | Favicon, app icons, avatars (navy tile included) |
| PNG icons | [`../../frontend/public/`](../../frontend/public/) | `apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png` |
| LinkedIn company cover | [`riqb-linkedin-company-cover.png`](riqb-linkedin-company-cover.png) | [Company page](https://www.linkedin.com/company/riqb/) cover, 1128 × 191 rendered at 2× (2256 × 382); the left quarter is kept clear for the page logo |
| LinkedIn profile banner | [`riqb-linkedin-banner.png`](riqb-linkedin-banner.png) | Personal profile background, 1584 × 396 |
| Social card | [`riqb-social-card.png`](riqb-social-card.png) | Open Graph / link previews, 1200 × 630 |

The mark is a shield containing an open eye: **monitor** (the eye watches), **detect** (the pupil is the point of
focus) and **protect** (the shield). Keep clear space around it of at least a quarter of its width. Do not
rotate, outline, recolour or add effects other than the soft turquoise glow used in the product.

The covers and social card are rendered from the HTML sources in [`templates/`](templates/), so they can be
edited and regenerated with any headless browser:

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --hide-scrollbars `
  --force-device-scale-factor=1 --window-size=1584,396 --screenshot="$PWD\riqb-linkedin-banner.png" `
  "file:///$($PWD -replace '\\','/')/templates/linkedin-banner.html"

& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --hide-scrollbars `
  --force-device-scale-factor=2 --window-size=1128,191 --screenshot="$PWD\riqb-linkedin-company-cover.png" `
  "file:///$($PWD -replace '\\','/')/templates/linkedin-company-cover.html"
```

## Colour

| Role | Name | Hex | Notes |
| --- | --- | --- | --- |
| Primary background | Deep Navy | `#081525` | Page canvas, app icon tile |
| Primary accent | Turquoise | `#38DFC5` | Brand, primary buttons, focus rings, active navigation |
| Accent hover | Light Turquoise | `#5BEED8` | Hover state of turquoise elements |
| Text on turquoise | Deep Teal | `#062A26` | 9.2 : 1 contrast on `#38DFC5` |
| Surface | Navy 2 | `#0C1C30` | Cards |
| Surface raised | Navy 3 | `#10243C` | Inputs, chips |
| Line | Navy line | `#1A3150` | Borders, grid lines |
| Text | Ice | `#E9F2FA` | Primary text, 16 : 1 on the canvas |
| Muted text | Steel | `#A3B6CB` / `#7E96B3` | Secondary (8.3 : 1) and tertiary (≥ 4.5 : 1 on every surface) text |

Status colours (green, amber, red) and chart series colours (blue CPU, orange memory, teal disk) are functional
and were chosen for colour-vision-deficiency separation. Turquoise is never used as a data series, so it is
never confused with a status or a metric.

## Typography

| Script | Typeface | Licence |
| --- | --- | --- |
| Latin | **Inter** (variable) | SIL Open Font License |
| Arabic | **IBM Plex Sans Arabic** (400–700) | SIL Open Font License |
| Code | JetBrains Mono, falling back to the system monospace | |

Both families are self-hosted in the dashboard (`@fontsource`) and the landing page (`site/assets/fonts`). The
wordmark uses Inter ExtraBold with wide tracking. Never letter-space Arabic text: it breaks the joins between
letters.

## Voice

Calm, precise and reassuring, the voice of an engineer on call who has it under control.

- Lead with what the reader gets: *Know about the outage before your customers do*.
- Say exactly what is measured. Every number in the product is real; never imply simulated data or customers we
  do not have.
- In Arabic, use Modern Standard Arabic with familiar technical terms: المعالج، الذاكرة، التنبيهات، الخدمات،
  زمن الاستجابة. Keep product names (Grafana, Prometheus, Docker) in Latin script.
- Use Latin digits in both languages, as the product does.

## Name clearance

RIQB / رِقب is a **working name**. Before any commercial registration, domain purchase, paid launch or public
announcement:

1. Search the trade-name register on the **Saudi Business Center** (المركز السعودي للأعمال) and reserve the
   name if it is available. Saudi commercial-name rules also consider names that are similar in sound or
   meaning, across business activities.
2. Search the **Saudi Authority for Intellectual Property (SAIP)** trademark database in Nice classes 9 and 42
   (software and SaaS), and file an application if clear.
3. An earlier search reported an online store selling monitoring equipment under the similar name **رُقب
   (RUQB)**. This could not be confirmed. Check whether it exists and how close its registration is.
4. Check domain and handle availability (`riqb.sa`, `riqb.io`, `riqb.dev`, LinkedIn, X, GitHub).

Steps 1 and 2 need the owner's own Nafath login and have not been taken yet. If the name is not available, the
identity in this guide (mark, colours, type, voice) carries over to a new name unchanged.

### Preliminary search, 18 December 2026

Free public checks only. Nothing was reserved, filed or bought.

| Check | Result |
| --- | --- |
| [WIPO Global Brand Database](https://branddb.wipo.int/) (includes a Saudi national collection), word marks containing `RIQB`, `رقب` and `RUQB` | No records |
| Same database, fuzzy match on `RIQB` | The most relevant results are distant names in unrelated classes (for example `RIB` in class 38, `BQI` in class 3) |
| `riqb.sa`, `riqb.com.sa`, `riqb.net.sa` (SaudiNIC whois) | Not registered |
| `riqb.io`, `riqb.net`, `riqb.ai`, `riqb.app`, `riqb.dev`, `riqb.co`, `riqb.cloud`, `getriqb.com` (RDAP) | Not registered |
| `riqb.com` | Registered since 2007 to a third party and parked (Above.com name servers), so likely for sale at a premium |
| GitHub | User name `riqb` taken by an unrelated account since 2021; this project uses the `riqbhq` organisation |

A clean WIPO result is encouraging but not a clearance: national data can lag, and SAIP also weighs names that
sound or mean the same. Steps 1 and 2 remain the deciding checks.
