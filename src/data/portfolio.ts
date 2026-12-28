export type ChapterSide = 'center' | 'left' | 'right';

export type ChapterEnv = 'underwater' | 'ocean' | 'indoor';

export type ChapterInkMode = 'light' | 'dark';

export type PortalOutType =
  | 'rise'
  | 'glide'
  | 'cube'
  | 'monitor'
  | 'laptop'
  | 'door'
  | 'none';

export type WorldKey =
  | 'underwater'
  | 'ocean-dock'
  | 'ocean-watchtower'
  | 'bedroom'
  | 'atelier'
  | 'cafe'
  | 'lab'
  | 'gallery'
  | 'darkroom'
  | 'skybridge'
  | 'ocean-horizon';

export type ChapterLandmark =
  | 'underwater'
  | 'dock'
  | 'watchtower'
  | 'signal'
  | 'boat'
  | 'boathouse'
  | 'sealab'
  | 'gantry'
  | 'pavilion'
  | 'bridge'
  | 'aperture';

export interface ChapterItem {
  id: string;
  code: string;
  shortLabel: string;
  title: string;
  mood: string;
  env: ChapterEnv;
  worldKey: WorldKey;
  portalOut: PortalOutType;
  portalLabel?: string;
  inkMode: ChapterInkMode;
  side: ChapterSide;
  landmark: ChapterLandmark;
  seaZone: 1 | 2 | 3 | 4;
  seaZoneLabel: string;
  statusTag: string;
  summary: string;
  scrollWeight: number;
  subPovCount?: number;
  hasChamber?: boolean;
}

export const chapters: ChapterItem[] = [
  {
    id: 'intro',
    code: 'INTRO',
    shortLabel: 'Dasar Laut',
    title: 'Michael Labs',
    mood: 'abyss',
    env: 'underwater',
    worldKey: 'underwater',
    portalOut: 'rise',
    portalLabel: 'Muncul ke Permukaan',
    inkMode: 'light',
    side: 'center',
    landmark: 'underwater',
    seaZone: 1,
    seaZoneLabel: 'Bawah Laut',
    statusTag: 'DEPTH -12M · START',
    summary:
      'Awal perjalanan di bawah permukaan sebelum naik menuju lautan kaca dan enam dimensi ruang kerja.',
    scrollWeight: 1.15,
    hasChamber: false,
  },
  {
    id: 'beranda',
    code: 'CH 00',
    shortLabel: 'Eksplorasi',
    title: 'Ruang Eksplorasi Digital',
    mood: 'obsidian',
    env: 'ocean',
    worldKey: 'ocean-dock',
    portalOut: 'glide',
    inkMode: 'light',
    side: 'left',
    landmark: 'dock',
    seaZone: 1,
    seaZoneLabel: 'Laut Kaca · Dermaga',
    statusTag: 'OBSERVATORY · SURFACE',
    summary:
      'Lintasan portofolio lintas dimensi: mulai dari laut kaca tenang menuju kamar kerja, studio perangkat, kafe editing, hingga laboratorium sistem.',
    scrollWeight: 1.25,
    hasChamber: false,
  },
  {
    id: 'profil',
    code: 'CH 01',
    shortLabel: 'Profil',
    title: 'Operator Sistem',
    mood: 'slate',
    env: 'ocean',
    worldKey: 'ocean-watchtower',
    portalOut: 'cube',
    portalLabel: 'Masuk Dimensi Rumah',
    inkMode: 'light',
    side: 'left',
    landmark: 'watchtower',
    seaZone: 1,
    seaZoneLabel: 'Laut Kaca · Watchtower',
    statusTag: 'DOSSIER · WIB LIVE',
    summary:
      'Identitas operator IT & video editor, tanda tangan digital, jam WIB langsung, serta akses dokumen CV.',
    scrollWeight: 1.55,
    hasChamber: true,
  },
  {
    id: 'sertifikat',
    code: 'CH 02',
    shortLabel: 'Sertifikat',
    title: 'Sinyal Terverifikasi',
    mood: 'warm-room',
    env: 'indoor',
    worldKey: 'bedroom',
    portalOut: 'monitor',
    portalLabel: 'Masuk Layar Monitor',
    inkMode: 'light',
    side: 'left',
    landmark: 'signal',
    seaZone: 1,
    seaZoneLabel: 'Dimensi Rumah',
    statusTag: 'WARM NIGHT · 6 KREDENSIAL',
    summary:
      '6 sertifikat resmi IT, UI/UX Figma, Cybersecurity, dan jaringan MikroTik yang tertata di dinding kamar setup malam.',
    scrollWeight: 2.35,
    subPovCount: 2,
    hasChamber: true,
  },
  {
    id: 'iphone',
    code: 'CH 03',
    shortLabel: 'Mobile',
    title: 'Mobile Frame',
    mood: 'atelier',
    env: 'indoor',
    worldKey: 'atelier',
    portalOut: 'cube',
    portalLabel: 'Masuk Kafe Malam',
    inkMode: 'light',
    side: 'left',
    landmark: 'boat',
    seaZone: 2,
    seaZoneLabel: 'Studio Produksi HP',
    statusTag: '9:19.5 · CLEANROOM ATELIER',
    summary:
      'Ruang produksi perangkat mobile dengan pedestal putar 360° untuk slot showcase iPhone 18 Pro Max 3D Burgundy.',
    scrollWeight: 1.55,
    hasChamber: true,
  },
  {
    id: 'resolve',
    code: 'CH 04',
    shortLabel: 'DaVinci',
    title: 'Color & Timeline',
    mood: 'cafe',
    env: 'indoor',
    worldKey: 'cafe',
    portalOut: 'laptop',
    portalLabel: 'Masuk Layar Laptop',
    inkMode: 'light',
    side: 'right',
    landmark: 'boathouse',
    seaZone: 2,
    seaZoneLabel: 'Kafe Malam',
    statusTag: 'BROADCAST · 24 FPS',
    summary:
      'Sudut kafe kayu bernuansa hangat untuk ruang kerja DaVinci Resolve mini lengkap dengan timeline, grading, dan 5 LUT.',
    scrollWeight: 1.65,
    hasChamber: true,
  },
  {
    id: 'windows',
    code: 'CH 05',
    shortLabel: 'Win 11 & ISO',
    title: 'OS Lab & ISO Vault',
    mood: 'lab',
    env: 'indoor',
    worldKey: 'lab',
    portalOut: 'cube',
    portalLabel: 'Masuk Galeri Proyek',
    inkMode: 'light',
    side: 'left',
    landmark: 'sealab',
    seaZone: 3,
    seaZoneLabel: 'Lab Komputer',
    statusTag: 'OS LAB & ISO VAULT',
    summary:
      'Laboratorium komputer dan rak server untuk simulator instalasi Windows 11 serta arsip ISO sistem operasi.',
    scrollWeight: 1.55,
    hasChamber: true,
  },
  {
    id: 'proyek',
    code: 'CH 06',
    shortLabel: 'Proyek',
    title: 'Arsip Kasus',
    mood: 'gallery',
    env: 'indoor',
    worldKey: 'gallery',
    portalOut: 'door',
    portalLabel: 'Masuk Studio Darkroom',
    inkMode: 'light',
    side: 'left',
    landmark: 'gantry',
    seaZone: 3,
    seaZoneLabel: 'Galeri Pameran',
    statusTag: 'EXHIBITION · CASE ARCHIVES',
    summary:
      'Dua studi kasus utama: Custom Windows Image & automated deployment serta pameran desain grafis dan video editing.',
    scrollWeight: 1.55,
    hasChamber: true,
  },
  {
    id: 'studio',
    code: 'CH 07',
    shortLabel: 'AEST',
    title: 'Editing Suite',
    mood: 'darkroom',
    env: 'indoor',
    worldKey: 'darkroom',
    portalOut: 'cube',
    portalLabel: 'Masuk Koridor Waktu',
    inkMode: 'light',
    side: 'right',
    landmark: 'pavilion',
    seaZone: 4,
    seaZoneLabel: 'Studio Darkroom',
    statusTag: 'CONTACT SHEET · 2021+',
    summary:
      'Akar kreatif AEST Project sejak masa karantina 2021+ dengan pedestal tengah untuk slot Logo 3D putar 360°.',
    scrollWeight: 1.55,
    hasChamber: true,
  },
  {
    id: 'perjalanan',
    code: 'CH 08',
    shortLabel: 'Karier',
    title: 'Log Karier 2021–2026',
    mood: 'skybridge',
    env: 'indoor',
    worldKey: 'skybridge',
    portalOut: 'cube',
    portalLabel: 'Kembali ke Laut',
    inkMode: 'light',
    side: 'center',
    landmark: 'bridge',
    seaZone: 4,
    seaZoneLabel: 'Koridor Waktu',
    statusTag: 'TIMELINE SCRUBBER · 2021–2026',
    summary:
      'Koridor dua jalur perkembangan karier: IT & Jaringan di sisi kiri serta Kreatif & Freelance di sisi kanan.',
    scrollWeight: 2.0,
    hasChamber: true,
  },
  {
    id: 'kontak',
    code: 'FINALE',
    shortLabel: 'Kontak',
    title: 'Open Horizon',
    mood: 'horizon',
    env: 'ocean',
    worldKey: 'ocean-horizon',
    portalOut: 'none',
    inkMode: 'dark',
    side: 'center',
    landmark: 'aperture',
    seaZone: 4,
    seaZoneLabel: 'Laut Kaca · Horizon',
    statusTag: 'OPEN HORIZON · KONTAK',
    summary:
      'Kembali ke lautan kaca tenang bersama cincin kompas logam untuk menutup perjalanan dan membuka komunikasi langsung.',
    scrollWeight: 1.2,
    hasChamber: false,
  },
];

export const portfolioData = {
  site: {
    title: 'Michael Labs — Portofolio',
    description:
      'Portofolio Michael Labs: Siswa SMK Dwija Bhakti (TKJ), optimasi sistem, jaringan, dan video editing.',
  },
  hero: {
    depthLabel: 'DEPTH -12M',
    label: 'IT & VIDEO EDITOR',
    title: 'Michael Labs',
    intro:
      'Saya Michael, pelajar SMK IT dan video editor yang membangun personal brand lewat optimasi sistem, jaringan, dan karya kreatif digital.',
    ctaPrimary: 'Muncul ke Permukaan',
    ctaSecondary: 'Lihat Proyek',
  },
  profile: {
    fullName: 'MICHAEL HILLAN ADAM',
    signatureText: 'Michael',
    location: 'Jombang, Indonesia',
    photo: '/images/photo profil.webp',
    photoAlt: 'Foto profil Michael Hillan Adam',
    lockscreenAvatar: '/images/user-lockscreen.webp',
    cvUrl: '/cv.pdf',
    cvLabel: 'Lihat CV',
    bio: 'Saya Michael, seorang IT professional dan video editor sekaligus siswa SMK Dwija Bhakti yang membangun personal brand lewat optimasi sistem, jaringan, dan karya kreatif digital serta terus meningkatkan pencapaian dan skill yang saya miliki.',
  },
  certificates: {
    eyebrow: 'Kredensial · IT, UI/UX & Cyber',
    title: 'Sertifikat & Pencapaian',
    countBadge: '6 Sertifikat Resmi',
    items: [
      {
        id: 'it-fundamental',
        badge: 'IT Fundamental',
        title: 'Sertifikat IT',
        subtitle: 'Sertifikasi Dasar Teknologi Informasi',
        image: '/images/Sertifikat IT.jpg',
        imageAlt: 'Sertifikat penyelesaian dasar IT',
      },
      {
        id: 'ui-ux-figma',
        badge: 'UI/UX · Figma',
        title: 'Sertifikat UI-UX Figma',
        subtitle: 'KelcaiGroup · Desain Antarmuka & Figma',
        image: '/images/Sertifikat KelcaiGroup UI - UX Figma.jpg',
        imageAlt: 'Sertifikat KelcaiGroup Figma UI/UX Design',
      },
      {
        id: 'cyber-competition',
        badge: 'Cyber Competition',
        title: 'Sertifikat Cyber Competition',
        subtitle: 'Jatim Cybersecurity Competition 2026',
        image: '/images/Sertifikat Cyber Competition.jpeg',
        imageAlt: 'Sertifikat resmi Jatim Cybersecurity Competition 2026',
      },
      {
        id: 'zero-day-mini-games',
        badge: 'Zero Day Mini Games',
        title: 'Sertifikat Cyber Zero Day Mini Games',
        subtitle: 'Kompetisi Keamanan Siber 2026',
        image: '/images/Serftifikat Cyber Zero Day Mini Games.jpeg',
        imageAlt: 'Sertifikat resmi kompetisi Cyber Zero Day Mini Games',
      },
      {
        id: 'cyber-basic',
        badge: 'Cyber Basic',
        title: 'Sertifikat Cyber Basic',
        subtitle: 'Dasar Keamanan Siber',
        image: '/images/Sertifikat Cyber Basic.jpg',
        imageAlt: 'Sertifikat pelatihan dasar keamanan siber',
      },
      {
        id: 'mikrotik-basic',
        badge: 'MikroTik Basic',
        title: 'Sertifikat Mikrotik Basic',
        subtitle: 'Dasar Jaringan MikroTik',
        image: '/images/Sertifikat Mikrotik Basic.jpg',
        imageAlt: 'Sertifikat pelatihan dasar jaringan MikroTik',
      },
    ],
  },
  projects: {
    eyebrow: 'Arsip Kasus',
    title: 'Studi Kasus Proyek',
    items: [
      {
        id: 'custom-windows-image',
        badge: 'OS & Automation',
        title: 'Custom Windows Image & Automated Deployment',
        problem:
          'Memangkas beban installer ISO Windows resmi dan mengotomatiskan instalasi agar lebih ringan serta konsisten.',
        process:
          'Modifikasi image .wim/.esd via DISM & MSMG Toolkit, penyesuaian registri/driver di NTLite, serta autounattend.xml (WSIM/Schneegans).',
        result: 'Slot hasil terukur menyusul (target: ukuran ISO / RAM idle terdokumentasi).',
        image: '/images/windows-project.webp',
        imageAlt: 'Ilustrasi konsep Custom Windows Image & optimasi sistem',
        tags: ['DISM', 'MSMG Toolkit', 'NTLite', 'autounattend.xml'],
        gallery: [
          {
            src: '/images/windows-installation.webp',
            alt: 'Tampilan proses instalasi Custom Windows Image',
            label: 'Installation',
          },
          {
            src: '/images/windows-home.webp',
            alt: 'Tampilan layar utama Custom Windows Image',
            label: 'Home',
          },
          {
            src: '/images/windows-menu.webp',
            alt: 'Tampilan menu kustom pada Custom Windows Image',
            label: 'Menu',
          },
          {
            src: '/images/windows-toolbar.webp',
            alt: 'Tampilan toolbar pada Custom Windows Image',
            label: 'Toolbar',
          },
        ],
      },
      {
        id: 'design-video-editing',
        badge: 'Creative & Media',
        title: 'Graphic Design & Video Editing Showcase',
        problem:
          'Menyajikan karya desain grafis dan penyuntingan video dengan alur visual yang konsisten untuk kebutuhan klien/brand.',
        process:
          'Penyusunan komposisi, pacing cut, color grading ringan, dan ekspor aset siap pakai untuk media sosial.',
        result: 'Cuplikan visual aktif; detail hasil proyek klien dapat ditambahkan menyusul.',
        image: '/images/creative-project.webp',
        imageAlt: 'Cuplikan karya desain grafis dan video editing',
        tags: ['Visual Identity', 'DaVinci Resolve', 'Adobe Design'],
        gallery: [
          {
            src: '/images/creative-premiere.webp',
            alt: 'Cuplikan ruang kerja editing di Adobe Premiere',
            label: 'Adobe Premiere',
          },
          {
            src: '/images/creative-davinci.webp',
            alt: 'Cuplikan ruang kerja editing dan color grading di DaVinci Resolve',
            label: 'DaVinci Resolve',
          },
        ],
      },
    ],
  },
  studio: {
    eyebrow: 'Studio & Akar Kreatif',
    badge: 'Sejak 2021+',
    title: 'AEST PROJECT',
    logo: '/images/Logo AEST Studio.png',
    description:
      'Di sinilah tempat awal saya belajar editing serta berbagai hal tentang fotografi dan videografi berada, sekaligus menjadi tempat dimulainya pertemanan terbaik dan seperjuangan saya melewati masa karantina Covid-19 di tahun 2021+ hingga saat ini.',
    tags: ['Editing', 'Fotografi', 'Videografi', '2021+'],
    milestones: [
      {
        period: '2021',
        label: 'Masa Karantina / Covid-19',
        detail: 'Titik awal belajar dunia editing, fotografi, dan videografi.',
      },
      {
        period: '2021+',
        label: 'Teman Terbaik & Seperjuangan',
        detail: 'Tumbuh bersama rekan satu perjalanan dan proses berkarya.',
      },
      {
        period: 'Kini',
        label: 'Masih Aktif Berjalan',
        detail: 'Menjadi fondasi kreatif yang terus berkembang hingga saat ini.',
      },
    ],
  },
  timeline: {
    eyebrow: 'Log Perkembangan',
    title: 'Perjalanan Karier (2021–2026)',
    tech: [
      { year: '2021', role: 'Kelas 7 MTs', desc: 'Mulai mengenal dasar komputer dan komponen perangkat keras.' },
      { year: '2022', role: 'Kelas 8 MTs', desc: 'Bongkar-pasang, konfigurasi, dan troubleshooting perangkat komputer.' },
      { year: '2023', role: 'Kelas 9 MTs', desc: 'Merakit PC pribadi dan mengeksplorasi software serta hardware.' },
      { year: '2024', role: 'Kelas 10 SMK', desc: 'Aktif di forum/komunitas IT, membangun relasi senior, dan ikut webinar.' },
      { year: '2025', role: 'Kelas 11 SMK', desc: 'Mengasah skill lewat ekstrakurikuler cybersecurity dan pemrograman.' },
      { year: '2025–2026', role: 'Kelas 12 SMK', desc: 'Mendalami network engineering (MikroTik), cloud computing, dan personal brand Michael Labs.' },
    ],
    creative: [
      { year: '2022', role: 'Desain & Editing', desc: 'Mempelajari desain grafis dan video editing hingga mulai membuka jasa.' },
      { year: '2023', role: 'Komunitas & Digital', desc: 'Belajar manajemen komunitas dan transaksi digital bersama rekan hingga membentuk grup aktif.' },
      { year: '2024', role: 'Freelance & Konsultasi', desc: 'Membuka layanan freelance dan konsultasi IT ringan.' },
      { year: '2025', role: 'Microjobs', desc: 'Memperluas variasi layanan melalui berbagai microjobs.' },
      { year: '2026', role: 'Pemeliharaan Skill', desc: 'Konsisten merawat kemampuan lintas bidang IT dan kreatif.' },
    ],
  },
  contact: {
    eyebrow: 'Open Horizon',
    title: 'Kontak & Tautan',
    email: 'mxch.official@gmail.com',
    githubLabel: 'Mxch-ID',
    githubUrl: 'https://github.com/Mxch-ID',
    instagramLabel: '@mxch.id',
    instagramUrl: 'https://instagram.com/mxch.id',
    copyright: '© 2026 Michael Labs',
  },
} as const;
