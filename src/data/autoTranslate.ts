type Lang = 'id' | 'en';

// Format: ['Teks Bahasa Indonesia', 'English Text']
// Otomatis bekerja dua arah (ID <-> EN) untuk teks layar, title, aria-label, dan placeholder.
// Setiap kali nanti nambah komponen baru atau nemu teks yang belum berubah, cukup tambah baris di sini!
export const AUTO_PAIRS: [string, string][] = [
  // --- LaptopResolvePreview ---
  ['Buka Laptop', 'Open Laptop'],
  ['Tutup Laptop', 'Close Laptop'],
  ['Tutup laptop', 'Close laptop'],
  ['Geser ke atas untuk membuka · Ketuk layar di HP', 'Swipe up to open · Tap lid on mobile'],
  ['Geser ke bawah pada bezel atas / bodi atau tekan', 'Swipe down on the top bezel / body or press'],
  ['Tutup', 'Close'],
  ['untuk melipat laptop kembali', 'to fold the laptop back'],
  ['Klik klip untuk loncat atau menambahkannya kembali ke timeline.', 'Click a clip to jump or add it back to the timeline.'],
  ['Siap render timeline.', 'Ready to render timeline.'],
  ['Geser ke atas/bawah atau tekan untuk buka-tutup laptop', 'Swipe up/down or tap to open/close laptop'],
  ['Geser ke bawah untuk menutup laptop', 'Swipe down to close laptop'],
  ['Geser ke atas atau tekan untuk membuka', 'Swipe up or tap to open'],
  ['Tutup layar laptop', 'Close laptop screen'],
  ['Tutup panel', 'Close panel'],
  ['Ke awal', 'Jump to start'],
  ['Ke akhir', 'Jump to end'],
  ['Play atau Pause', 'Play or Pause'],
  ['Potong klip di playhead (Blade)', 'Split clip at playhead (Blade)'],
  ['Hapus klip terpilih', 'Delete selected clip'],
    // --- LaptopResolvePreview (tambahan) ---
  [
    'Geser ke atas atau tekan laptop untuk membuka ruang kerja DaVinci Resolve mini dengan footage otomatis',
    'Swipe up or tap the laptop to open the mini DaVinci Resolve workspace with automatic footage',
  ],
  [
    'Coba potong klip, ganti LUT warna, atau simulasikan render.',
    'Try splitting clips, switching color LUTs, or simulating a render.',
  ],

  // --- WindowsSetupPreview ---
  [
    'Pratinjau langsung ISO Setup Windows 11 All Pack di dalam monitor 24 inci. Pilih edisi (Home, Education, Pro), atur partisi storage, lalu lanjutkan hingga instalasi selesai.',
    'Live preview of the Windows 11 All Pack ISO Setup inside a 24-inch monitor. Choose an edition (Home, Education, Pro), configure storage partitions, then proceed until installation finishes.',
  ],
  [
    'Pratinjau langsung ISO Setup Windows 11 All Pack di dalam monitor 20 inci. Pilih edisi (Home, Education, Pro), atur partisi storage, lalu lanjutkan hingga instalasi selesai.',
    'Live preview of the Windows 11 All Pack ISO Setup inside a 20-inch monitor. Choose an edition (Home, Education, Pro), configure storage partitions, then proceed until installation finishes.',
  ],
  ['Ulangi Setup', 'Restart Setup'],


  // --- BaseLayout Lockscreen (opsional jika muncul) ---
  ['Tekan untuk masuk', 'Click to sign in'],

  // --- WindowsSetupPreview ---
  // Tambahkan baris ['Teks Indo di layar', 'English text'], di bawah ini sesuai teks yang tampil:
];

// Pola dinamis (untuk teks yang ada angka / nama file berubah-ubah)
type DynamicRule = {
  id: RegExp;
  en: RegExp;
  toEn: (m: RegExpMatchArray) => string;
  toId: (m: RegExpMatchArray) => string;
};

const DYNAMIC_RULES: DynamicRule[] = [
  {
    id: /^Selesai:\s*(.+)$/,
    en: /^Done:\s*(.+)$/,
    toEn: (m) => `Done: ${m[1]}`,
    toId: (m) => `Selesai: ${m[1]}`,
  },
  {
    id: /^Memformat Drive\s+(.+)\.\.\.$/,
    en: /^Formatting Drive\s+(.+)\.\.\.$/,
    toEn: (m) => `Formatting Drive ${m[1]}...`,
    toId: (m) => `Memformat Drive ${m[1]}...`,
  },
];

const SKIP_SELECTOR =
  'script, style, svg, canvas, code, pre, textarea, [data-i18n], [data-lang-toggle], [data-theme-toggle]';
const ATTRS = ['title', 'aria-label', 'placeholder'] as const;

const idToEn = new Map<string, string>();
const enToId = new Map<string, string>();

for (const [idText, enText] of AUTO_PAIRS) {
  if (!idText || !enText || idText === enText) continue;
  idToEn.set(idText, enText);
  enToId.set(enText, idText);
}

let observer: MutationObserver | null = null;
let isApplying = false;

function getCurrentLang(): Lang {
  return document.documentElement.lang === 'en' ? 'en' : 'id';
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function translateString(trimmed: string, lang: Lang): string | null {
  const exact = lang === 'en' ? idToEn.get(trimmed) : enToId.get(trimmed);
  if (exact) return exact;

  for (const rule of DYNAMIC_RULES) {
    const match = trimmed.match(lang === 'en' ? rule.id : rule.en);
    if (match) return lang === 'en' ? rule.toEn(match) : rule.toId(match);
  }
  return null;
}

function translateTextNode(node: Text, lang: Lang) {
  if (node.parentElement?.closest(SKIP_SELECTOR)) return;
  const raw = node.nodeValue;
  if (!raw) return;
  const trimmed = normalize(raw);
  if (!trimmed) return;
  const match = translateString(trimmed, lang);
  if (!match || match === trimmed) return;
  const lead = raw.match(/^\s*/)?.[0] ?? '';
  const trail = raw.match(/\s*$/)?.[0] ?? '';
  const next = `${lead}${match}${trail}`;
  if (raw !== next) node.nodeValue = next;
}

function translateElementAttrs(el: Element, lang: Lang) {
  if (el.closest(SKIP_SELECTOR)) return;
  for (const attr of ATTRS) {
    const raw = el.getAttribute(attr);
    if (!raw) continue;
    const trimmed = normalize(raw);
    const next = translateString(trimmed, lang);
    if (next && next !== trimmed) el.setAttribute(attr, next);
  }
}

function translateSubtree(root: Node, lang: Lang) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root as Text, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const rootEl = root as Element;
  if (rootEl.closest(SKIP_SELECTOR)) return;

  translateElementAttrs(rootEl, lang);

  const walker = document.createTreeWalker(
    rootEl,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as Element).matches(SKIP_SELECTOR)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    }
  );

  while (walker.nextNode()) {
    const current = walker.currentNode;
    if (current.nodeType === Node.TEXT_NODE) {
      translateTextNode(current as Text, lang);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      translateElementAttrs(current as Element, lang);
    }
  }
}

function connectObserver() {
  if (!observer || !document.body) return;
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function handleMutations(mutations: MutationRecord[]) {
  if (isApplying) return;
  const lang = getCurrentLang();
  isApplying = true;
  observer?.disconnect();
  try {
    for (const m of mutations) {
      if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
        translateTextNode(m.target as Text, lang);
      } else if (m.type === 'childList') {
        m.addedNodes.forEach((node) => translateSubtree(node, lang));
      }
    }
  } finally {
    isApplying = false;
    connectObserver();
  }
}

export function applyAutoTranslate(lang: Lang) {
  if (!document.body) return;
  isApplying = true;
  observer?.disconnect();
  try {
    translateSubtree(document.body, lang);
  } finally {
    isApplying = false;
    connectObserver();
  }
}

export function startAutoTranslate() {
  if (observer || !document.body) return;
  observer = new MutationObserver(handleMutations);
  connectObserver();
}
