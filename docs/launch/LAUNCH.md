# RIQB | رِقب — Launch kit

Everything needed to announce RIQB, ready to copy. The landing page and the LinkedIn company page are live,
but **nothing has been posted, registered or purchased yet.** Each open step below is for the founder to take
when ready.

## Assets

| Asset | File |
| --- | --- |
| LinkedIn company cover (1128 × 191, at 2×) | [`../brand/riqb-linkedin-company-cover.png`](../brand/riqb-linkedin-company-cover.png) |
| LinkedIn profile banner (1584 × 396) | [`../brand/riqb-linkedin-banner.png`](../brand/riqb-linkedin-banner.png) |
| Logo / avatar (512 × 512) | [`../../frontend/public/icon-512.png`](../../frontend/public/icon-512.png) |
| Link preview image (1200 × 630) | [`../brand/riqb-social-card.png`](../brand/riqb-social-card.png) |
| Screenshots, English | [`../screenshots/`](../screenshots/) |
| Screenshots, Arabic | [`../screenshots/ar/`](../screenshots/ar/) |
| Landing page | https://riqb.pages.dev/ (source: [`../../site/`](../../site/)) |

## Launch checklist

Cost target: **0 SAR**. Every item is free unless marked.

- [ ] **Name clearance**: Saudi Business Center trade-name search and SAIP trademark search (classes 9 and 42).
      See [BRAND.md](../brand/BRAND.md#name-clearance). Do this first; everything below depends on it.
      A preliminary WIPO and domain search found no conflict and `riqb.sa` free
      ([results](../brand/BRAND.md#preliminary-search-18-december-2026)).
- [x] **Repository**: `riqb-rebrand` merged (#1), the repository renamed to `riqb` and moved to the
      [`riqbhq`](https://github.com/riqbhq) organisation: [`riqbhq/riqb`](https://github.com/riqbhq/riqb). GitHub
      redirects the old URLs, so existing clones keep working.
- [x] **Repository details**: description set to *RIQB | رِقب — Cloud infrastructure monitoring & website
      reliability · Monitor. Detect. Protect.* and topics `arabic`, `rtl`, `saudi-arabia` added (GitHub allows
      20 topics, so `psutil` made way).
- [x] **Landing page**: published free on Cloudflare Pages at https://riqb.pages.dev/, redeployed automatically from
      [`site/`](../../site/) ([details](../../site/README.md)).
- [ ] **Domain** *(paid, optional)*: only after name clearance. `.sa` domains are registered through SaudiNIC.
- [x] **LinkedIn company page**: live at [linkedin.com/company/riqb](https://www.linkedin.com/company/riqb/).
      Name *RIQB | رِقب*, tagline *Monitor. Detect. Protect. Cloud infrastructure monitoring & website
      reliability, built in Riyadh.*, industry *Software Development*, headquarters Riyadh, founded 2026, logo
      `icon-512.png`, cover `riqb-linkedin-company-cover.png`, bilingual About, 11 specialties and a
      *Visit website* button to https://riqb.pages.dev/. No posts yet.
- [x] **Founder profile**: RIQB is listed under **Projects**, not Experience, as *RIQB | Cloud Infrastructure
      Monitoring & Reliability* (December 2026 to present), with the skills Cloud Computing, Infrastructure
      Monitoring, Site Reliability Engineering, Docker and Prometheus.io and a link card to
      https://riqb.pages.dev/. The headline includes *Founder @ RIQB*, About opens with a line about RIQB, and
      contact info lists https://riqb.pages.dev/ and the renamed GitHub account.
- [ ] **Announcement post**: one of the posts below, with the Arabic dashboard screenshot or the social card.
      Post it from the personal profile, then reshare it from the company page.
- [ ] **Verification before going public**: run the full stack with `docker compose up -d --build --wait`,
      check both languages on desktop and on a phone, and run `npm audit` and `pip-audit`.

## LinkedIn post (Arabic)

> أطلقنا اليوم **رِقب (RIQB)** 🛡️ منصة مفتوحة المصدر لمراقبة البنية التحتية السحابية وموثوقية المواقع، صُممت في الرياض.
>
> **راقب. اكتشف. احمِ.**
>
> 🔹 **راقب**: قياسات حقيقية كل 5 ثوانٍ للمعالج والذاكرة والقرص والشبكة، وفحوصات صحة HTTP لكل خدمة.
> 🔹 **اكتشف**: التوقف والبطء وتجاوز الحدود، مع تجاهل الارتفاعات العابرة حتى لا تتحول التنبيهات إلى ضجيج.
> 🔹 **احمِ**: تنبيهات بمستويات تحذير وحرج تتصاعد وتُغلق تلقائياً، مع سجل كامل ومتوسط زمن الحل.
>
> واجهة عربية كاملة من اليمين لليسار، ومتكاملة مع Prometheus وGrafana وAlertmanager، وتعمل بأمر واحد عبر Docker Compose. الاستضافة ذاتية، فبياناتك تبقى على خوادمك.
>
> الشيفرة مفتوحة بالكامل تحت رخصة MIT، ويسعدنا أن نسمع ملاحظاتكم 👇
> [رابط المستودع]
>
> #رقب #مراقبة_الأنظمة #DevOps #SRE #الرياض #مفتوح_المصدر

## LinkedIn post (English)

> Introducing **RIQB (رِقب)** 🛡️, an open-source platform for cloud infrastructure monitoring and website
> reliability, built in Riyadh.
>
> **Monitor. Detect. Protect.**
>
> 🔹 **Monitor**: real CPU, memory, disk and network measurements every 5 seconds, plus HTTP health checks for
> every service.
> 🔹 **Detect**: downtime, slow responses and threshold breaches, while ignoring short spikes so alerts never
> become noise.
> 🔹 **Protect**: warning and critical alerts that escalate and resolve on their own, with full history and mean
> time to resolve.
>
> It ships with a complete right-to-left Arabic interface, integrates natively with Prometheus, Grafana and
> Alertmanager, and starts with a single Docker Compose command. Self-hosted, so your data stays on your servers.
>
> Fully open source under the MIT licence. Feedback welcome 👇
> [repository link]
>
> #RIQB #Observability #DevOps #SRE #Riyadh #OpenSource #SaudiTech

## Short bios

| Length | Arabic | English |
| --- | --- | --- |
| One line | رِقب: مراقبة البنية التحتية السحابية وموثوقية المواقع، من الرياض. | RIQB: cloud infrastructure monitoring and website reliability, from Riyadh. |
| Tagline | راقب. اكتشف. احمِ. | Monitor. Detect. Protect. |
| About (LinkedIn) | رِقب منصة مفتوحة المصدر تراقب الخوادم والمواقع على مدار الساعة، وتكتشف الأعطال والبطء قبل أن يلاحظها العملاء، بواجهة عربية وإنجليزية. | RIQB is an open-source platform that watches servers and websites around the clock and catches outages and slowdowns before customers notice, in Arabic and English. |
