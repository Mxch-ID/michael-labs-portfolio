export const translations = {
  id: {
    siteTitle: "Michael Labs — Portofolio",
    siteDesc: "Portofolio Michael Labs: Siswa SMK Dwija Bhakti (TKJ), optimasi sistem, jaringan, dan video editing.",
    nav: {
      home: "Beranda",
      projects: "Proyek",
      timeline: "Perjalanan",
      contact: "Kontak",
    },
    hero: {
      label: "Siswa SMK Dwija Bhakti — IT & Editor",
      title: "Michael Labs",
      intro: "Saya Michael, pelajar SMK IT dan video editor yang membangun personal brand lewat optimasi sistem, jaringan, dan karya kreatif digital.",
      ctaProjects: "Lihat Proyek",
      ctaContact: "Hubungi Saya",
    },
    sections: {
      projectsTitle: "Studi Kasus Proyek",
      timelineTitle: "Perjalanan Karier (2021–2026)",
      contactTitle: "Kontak & Tautan",
    },
    projects: {
      items: [
        {
          id: "custom-windows-image",
          badge: "OS & Automation",
          title: "Custom Windows Image & Automated Deployment",
          problem: "Memangkas beban installer ISO Windows resmi dan mengotomatiskan instalasi agar lebih ringan serta konsisten.",
          process: "Modifikasi image .wim/.esd via DISM & MSMG Toolkit, penyesuaian registri/driver di NTLite, serta autounattend.xml (WSIM/Schneegans).",
          result: "Slot hasil terukur & foto menyusul (target: ukuran ISO/RAM idle terdokumentasi).",
          placeholderNote: "Placeholder 16:9 — Foto Proyek 1 (WebP/AVIF)",
          tags: ["DISM", "MSMG Toolkit", "NTLite", "autounattend.xml"],
        },
        {
          id: "design-video-editing",
          badge: "Creative & Media",
          title: "Graphic Design & Video Editing Showcase",
          problem: "Menyajikan karya desain grafis dan penyuntingan video dengan alur visual yang konsisten untuk kebutuhan klien/brand.",
          process: "Penyusunan komposisi, pacing cut, color grading ringan, dan ekspor aset siap pakai untuk media sosial.",
          result: "Slot hasil & cuplikan karya menyusul (siap diisi setelah kompresi Squoosh).",
          placeholderNote: "Placeholder 16:9 — Foto Proyek 2 (WebP/AVIF)",
          tags: ["Video Editing", "Graphic Design", "Visual Identity"],
        },
      ],
    },
  },
  en: {
    siteTitle: "Michael Labs — Portfolio",
    siteDesc: "Michael Labs portfolio: Vocational IT student (TKJ), system optimization, networking, and video editing.",
    nav: {
      home: "Home",
      projects: "Projects",
      timeline: "Timeline",
      contact: "Contact",
    },
    hero: {
      label: "SMK Dwija Bhakti Student — IT & Editor",
      title: "Michael Labs",
      intro: "I'm Michael, a vocational IT student and video editor building my personal brand through hands-on system optimization, networking, and creative digital work.",
      ctaProjects: "View Projects",
      ctaContact: "Contact Me",
    },
    sections: {
      projectsTitle: "Project Case Studies",
      timelineTitle: "Career Journey (2021–2026)",
      contactTitle: "Contact & Links",
    },
    projects: {
      items: [
        {
          id: "custom-windows-image",
          badge: "OS & Automation",
          title: "Custom Windows Image & Automated Deployment",
          problem: "Trimming official Windows ISO installers and automating setup for lighter, more consistent deployments.",
          process: "Modified .wim/.esd images via DISM & MSMG Toolkit, registry/driver tuning in NTLite, and autounattend.xml (WSIM/Schneegans).",
          result: "Measured outcome & photo pending (target: documented ISO size / idle RAM).",
          placeholderNote: "16:9 Placeholder — Project 1 Image (WebP/AVIF)",
          tags: ["DISM", "MSMG Toolkit", "NTLite", "autounattend.xml"],
        },
        {
          id: "design-video-editing",
          badge: "Creative & Media",
          title: "Graphic Design & Video Editing Showcase",
          problem: "Presenting graphic design and video editing work with cohesive pacing and visual hierarchy.",
          process: "Layout composition, timeline cutting, subtle color grading, and export-ready social assets.",
          result: "Outcome & sample visuals pending (ready once compressed via Squoosh).",
          placeholderNote: "16:9 Placeholder — Project 2 Image (WebP/AVIF)",
          tags: ["Video Editing", "Graphic Design", "Visual Identity"],
        },
      ],
    },
  },
} as const;