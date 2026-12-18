import type { Lang } from "./context";

// The API keeps its messages in English: they are also written to logs and
// sent to Alertmanager. The dashboard localises the formulaic ones here, and
// anything it does not recognise (a custom Prometheus rule, an unusual error)
// is shown as the backend wrote it.

const METRIC: Record<string, string> = {
  "CPU utilisation": "استخدام المعالج",
  "Memory utilisation": "استخدام الذاكرة",
  "Disk utilisation": "استخدام القرص",
};

const SEVERITY: Record<string, string> = { warning: "التحذير", critical: "الحرج" };

type Rule = [RegExp, (...groups: string[]) => string];

const RULES: Rule[] = [
  // Overall health reasons (core.py)
  [/^All systems operational$/, () => "جميع الأنظمة تعمل بكفاءة"],
  [/^(\d+) services? down$/, (n) => `خدمات متوقفة: ${n}`],
  [/^(\d+) services? degraded$/, (n) => `خدمات بأداء متراجع: ${n}`],
  [/^(\d+) services? awaiting first check$/, (n) => `خدمات بانتظار أول فحص: ${n}`],
  [/^(\d+) critical alerts? active$/, (n) => `تنبيهات حرجة نشطة: ${n}`],
  [/^(\d+) warning alerts? active$/, (n) => `تحذيرات نشطة: ${n}`],

  // System alerts (alerts.py)
  [/^High (CPU|Memory|Disk) utilisation$/, (m) => `ارتفاع ${METRIC[`${m} utilisation`]}`],
  [
    /^(CPU|Memory|Disk) utilisation is ([\d.]+)%, above the (warning|critical) threshold of ([\d.]+)%$/,
    (m, value, sev, threshold) =>
      `${METRIC[`${m} utilisation`]} عند ${value}%، متجاوزاً حدّ ${SEVERITY[sev]} البالغ ${threshold}%`,
  ],

  // Service alerts (alerts.py). The scrape-target rule must win over "X is down".
  [/^Scrape target (.+) is down$/, (job) => `هدف الجمع ${job} متوقف`],
  [/^(.+) is down$/, (name) => `الخدمة ${name} متوقفة`],
  [/^(.+) is responding slowly$/, (name) => `الخدمة ${name} تستجيب ببطء`],
  [
    /^(\d+) consecutive health checks failed\. Last error: (.*)$/s,
    (n, error) => `فشلت ${n} فحوصات صحة متتالية. آخر خطأ: ${localizeServerText("ar", error)}`,
  ],
  [
    /^Response time ([\d.]+) ms exceeds the ([\d.]+) ms threshold$/,
    (rt, th) => `زمن الاستجابة ${rt} ms يتجاوز الحدّ المسموح ${th} ms`,
  ],

  // Health check results (services.py)
  [/^Timed out after ([\d.]+)s$/, (s) => `انتهت المهلة بعد ${s} ث`],
  [/^Connection error: (.*)$/s, (detail) => `تعذّر الاتصال: ${detail}`],
  [/^Unexpected status code (\d+)$/, (code) => `رمز حالة غير متوقع ${code}`],
  [
    /^Slow response: ([\d.]+) ms \(threshold ([\d.]+) ms\)$/,
    (rt, th) => `استجابة بطيئة: ${rt} ms (الحدّ ${th} ms)`,
  ],
  [/^unknown$/, () => "غير معروف"],

  // Bundled Prometheus rules (infra/prometheus/rules/riqb-alerts.yml)
  [/^CPU has averaged above (\d+)% for 10 minutes$/, (p) => `متوسط استخدام المعالج فوق ${p}% لمدة 10 دقائق`],
  [/^Memory has averaged above (\d+)% for 10 minutes$/, (p) => `متوسط استخدام الذاكرة فوق ${p}% لمدة 10 دقائق`],
  [/^Disk is predicted to fill up within 24 hours$/, () => "يُتوقع امتلاء القرص خلال 24 ساعة"],
  [/^(.+) availability below 90% \(15m\)$/, (s) => `توفر ${s} أقل من 90% (15 دقيقة)`],
  [/^(.+) p95 latency above 750 ms$/, (s) => `زمن استجابة ${s} (p95) فوق 750 ms`],
  [/^(.+) fails more than 25% of health checks$/, (s) => `${s} يفشل في أكثر من 25% من فحوصات الصحة`],
];

export function localizeServerText(lang: Lang, text: string): string {
  if (lang !== "ar" || !text) return text;
  for (const [pattern, render] of RULES) {
    const match = pattern.exec(text);
    if (match) return render(...match.slice(1));
  }
  return text;
}

const API_UNREACHABLE = "Cannot reach the RIQB API. Is the backend running?";

// Request guards in backend/app/security.py.
const GUARDS: Record<string, string> = {
  "Cross-origin write requests are not allowed":
    "رُفض الطلب لأنه صادر من موقع آخر. أجرِ التعديلات من لوحة RIQB نفسها.",
  "This host name is not allowed. Add it to RIQB_ALLOWED_HOSTS.":
    "اسم المضيف هذا غير مسموح به. أضفه إلى RIQB_ALLOWED_HOSTS.",
};

/** Localises an error message shown in an error state or a form notice. */
export function localizeApiError(lang: Lang, message: string): string {
  if (lang !== "ar") return message;
  if (message === API_UNREACHABLE) return "تعذّر الوصول إلى واجهة RIQB البرمجية. تأكد من تشغيل الخادم الخلفي.";
  if (Object.hasOwn(GUARDS, message)) return GUARDS[message];
  const conflict = /^Service '(.+)' already exists$/.exec(message);
  if (conflict) return `الخدمة '${conflict[1]}' موجودة مسبقاً`;
  const missing = /^Service '(.+)' not found$/.exec(message);
  if (missing) return `الخدمة '${missing[1]}' غير موجودة`;
  let text = localizeServerText(lang, message);
  for (const [pattern, replacement] of VALIDATION) text = text.replace(pattern, replacement);
  return text;
}

// Pydantic validation messages from models.py, as joined by lib/api.ts.
const VALIDATION: [RegExp, string][] = [
  [/Value error, /g, ""],
  [/(cpu|memory|disk)_warning must be lower than \1_critical/g, "يجب أن يكون حدّ التحذير أقل من الحدّ الحرج ($1)"],
  [/timeout_seconds must be lower than interval_seconds/g, "يجب أن تكون مهلة الفحص أقل من الفاصل بين الفحوصات"],
  [/expected_status must contain at least one code/g, "أدخل رمز حالة HTTP واحداً على الأقل"],
  [/invalid HTTP status code: (\d+)/g, "رمز حالة HTTP غير صالح: $1"],
  [/Service URLs cannot contain credentials/g, "لا يجوز أن يحتوي رابط الخدمة على اسم مستخدم أو كلمة مرور"],
];
