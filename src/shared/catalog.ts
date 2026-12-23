export type AppId = 'electrova' | 'bookify' | 'nexora' | 'careerly' | 'bite';
export type UserRole = 'customer' | 'staff' | 'admin';

export interface AppThemeMeta {
  id: AppId;
  name: string;
  tagline: string;
  domainLabel: string;
  accentHex: string;
  heroImage: string;
  description: string;
}

export const SUITE_IMAGES = {
  electrovaHero: '/src/assets/images/electrova_hero_1798053626607.jpg',
  electrovaDevice: '/src/assets/images/electrova_device_1798053626502.jpg',
  bookifyHero: '/src/assets/images/bookify_hero_1798053627366.jpg',
  nexoraHero: '/src/assets/images/nexora_hero_1798053627125.jpg',
  careerlyHero: '/src/assets/images/careerly_hero_1798053625742.jpg',
  biteHero: '/src/assets/images/bite_hero_1798053626241.jpg',
} as const;

export const APP_REGISTRY: AppThemeMeta[] = [
  {
    id: 'electrova',
    name: 'ELECTROVA',
    tagline: 'Precision hardware engineered for deep work',
    domainLabel: 'Hardware Commerce',
    accentHex: '#22d3ee',
    heroImage: SUITE_IMAGES.electrovaHero,
    description: 'Modular compute stations, spatial optics, and acoustic hardware with server-verified simulated checkout.',
  },
  {
    id: 'bookify',
    name: 'BOOKIFY',
    tagline: 'Quiet reservations for executive & wellness suites',
    domainLabel: 'Appointment Platform',
    accentHex: '#e5a94c',
    heroImage: SUITE_IMAGES.bookifyHero,
    description: 'Conflict-aware slot scheduling, specialist routing, and role-isolated reservation management.',
  },
  {
    id: 'nexora',
    name: 'NEXORA',
    tagline: 'Structured curricula for resilient engineers',
    domainLabel: 'Learning Academy',
    accentHex: '#818cf8',
    heroImage: SUITE_IMAGES.nexoraHero,
    description: 'Track-based engineering and security courses with lesson progression and persisted enrollments.',
  },
  {
    id: 'careerly',
    name: 'CAREERLY',
    tagline: 'Technical hiring with verified document intake',
    domainLabel: 'Recruitment Portal',
    accentHex: '#34d399',
    heroImage: SUITE_IMAGES.careerlyHero,
    description: 'Role discovery and candidate pipelines protected by magic-byte CV validation and private keys.',
  },
  {
    id: 'bite',
    name: 'BITE',
    tagline: 'Minimalist tasting courses ordered directly from the kitchen',
    domainLabel: 'Culinary Ordering',
    accentHex: '#eb7c4b',
    heroImage: SUITE_IMAGES.biteHero,
    description: 'Dietary-aware menus, sanitized order notes, server-verified totals, and live kitchen queues.',
  },
];

export interface ElectrovaProduct {
  id: string;
  name: string;
  category: 'Compute' | 'Optics' | 'Audio' | 'Power' | 'Wearables';
  priceCents: number;
  stock: number;
  summary: string;
  specs: string[];
  imageUrl: string;
  featured: boolean;
}

export interface BookifyService {
  id: string;
  title: string;
  category: 'Strategy' | 'Wellness' | 'Architecture' | 'Security';
  durationMinutes: number;
  priceCents: number;
  specialist: string;
  summary: string;
}

export interface NexoraCourse {
  id: string;
  title: string;
  track: 'Security' | 'Systems' | 'Design' | 'Quantum';
  level: 'Foundation' | 'Intermediate' | 'Advanced';
  instructor: string;
  lessonCount: number;
  durationHours: number;
  summary: string;
}

export interface CareerlyJob {
  id: string;
  title: string;
  department: 'Security' | 'Engineering' | 'Design' | 'Operations';
  location: string;
  workMode: 'Remote' | 'Hybrid' | 'Onsite';
  salaryRange: string;
  summary: string;
  status: 'open' | 'closed';
}

export interface BiteMenuItem {
  id: string;
  name: string;
  course: 'Starters' | 'Mains' | 'Tasting' | 'Desserts' | 'Beverages';
  priceCents: number;
  dietary: 'Standard' | 'Vegan' | 'Gluten-Free' | 'Pescatarian';
  description: string;
  available: boolean;
}

export const INITIAL_ELECTROVA_PRODUCTS: ElectrovaProduct[] = [
  {
    id: 'el-obsidian-workstation',
    name: 'Obsidian Blade X1',
    category: 'Compute',
    priceCents: 289900,
    stock: 14,
    summary: 'CNC-milled titanium workstation with swappable neural compute modules and silent vapor cooling.',
    specs: ['64 GB Unified Memory', '4 TB Encrypted NVMe', '22-hour Battery Cell'],
    imageUrl: SUITE_IMAGES.electrovaHero,
    featured: true,
  },
  {
    id: 'el-sapphire-optics',
    name: 'Lumine Spatial Glass',
    category: 'Optics',
    priceCents: 149900,
    stock: 9,
    summary: 'Featherweight smoked-sapphire optical eyewear projecting crisp dual 4K virtual workspaces.',
    specs: ['Titanium Bridge Frame', 'Micro-OLED Waveguide', 'Hardware Camera Shutter'],
    imageUrl: SUITE_IMAGES.electrovaDevice,
    featured: true,
  },
  {
    id: 'el-aether-audio',
    name: 'Acoustic Monolith S4',
    category: 'Audio',
    priceCents: 64900,
    stock: 26,
    summary: 'Adaptive planar-magnetic studio headphones with local zero-cloud noise cancellation.',
    specs: ['10Hz – 45kHz Response', 'Machined Aluminum Cups', 'Lossless USB-C DAC'],
    imageUrl: SUITE_IMAGES.electrovaHero,
    featured: false,
  },
  {
    id: 'el-cryo-dock',
    name: 'Pulse Array Power Dock',
    category: 'Power',
    priceCents: 42900,
    stock: 31,
    summary: 'Solid-state 240W desk hub delivering surge-isolated charging and dual Thunderbolt lanes.',
    specs: ['240W GaN Output', '8x Isolated Ports', 'Thermal Telemetry LED'],
    imageUrl: SUITE_IMAGES.electrovaDevice,
    featured: false,
  },
  {
    id: 'el-verge-band',
    name: 'Vektor Biometric Ring',
    category: 'Wearables',
    priceCents: 38900,
    stock: 42,
    summary: 'Encrypted sleep, recovery, and thermal sensor ring storing all telemetry exclusively on-device.',
    specs: ['Grade 5 Titanium', '10-Day Charge Cycle', 'End-to-End Local Vault'],
    imageUrl: SUITE_IMAGES.electrovaDevice,
    featured: false,
  },
  {
    id: 'el-vault-drive',
    name: 'Helix Hardware Key Vault',
    category: 'Compute',
    priceCents: 21900,
    stock: 54,
    summary: 'FIDO2 hardware security enclave and tamper-evident SSD enclosure with physical write-lock.',
    specs: ['AES-256 XTS Engine', 'IP68 Anodized Shell', 'Biometric Unlock'],
    imageUrl: SUITE_IMAGES.electrovaHero,
    featured: false,
  },
];

export const INITIAL_BOOKIFY_SERVICES: BookifyService[] = [
  {
    id: 'bk-security-review',
    title: 'Zero-Trust Architecture Review',
    category: 'Security',
    durationMinutes: 90,
    priceCents: 45000,
    specialist: 'Dr. Elena Vance',
    summary: 'Deep-dive threat modeling, IAM boundary audit, and rule hardening workshop for engineering teams.',
  },
  {
    id: 'bk-recovery-chamber',
    title: 'Thermal Recovery Sanctuary',
    category: 'Wellness',
    durationMinutes: 60,
    priceCents: 18500,
    specialist: 'Kenji Takahashi',
    summary: 'Guided infrared sauna, acoustic breathwork, and cold-immersion session inside our private pavilion.',
  },
  {
    id: 'bk-spatial-design',
    title: 'Design System Consultation',
    category: 'Architecture',
    durationMinutes: 75,
    priceCents: 32000,
    specialist: 'Claire Beaumont',
    summary: 'Typography pairing, accessibility contrast audit, and multi-brand design token architecture.',
  },
  {
    id: 'bk-exec-briefing',
    title: 'Executive Roadmap Briefing',
    category: 'Strategy',
    durationMinutes: 60,
    priceCents: 29000,
    specialist: 'Marcus Lindholm',
    summary: 'Private studio session aligning technical debt reduction, compliance targets, and product milestones.',
  },
];

export const INITIAL_NEXORA_COURSES: NexoraCourse[] = [
  {
    id: 'nx-firestore-hardening',
    title: 'Zero-Trust Cloud Firestore & Rules Engineering',
    track: 'Security',
    level: 'Advanced',
    instructor: 'Nadia Okafor',
    lessonCount: 12,
    durationHours: 9,
    summary: 'Design fail-closed schemas, isolate PII, eliminate shadow-field mass assignment, and test with negative probes.',
  },
  {
    id: 'nx-distributed-systems',
    title: 'Deterministic Distributed Systems Architecture',
    track: 'Systems',
    level: 'Intermediate',
    instructor: 'Henrik Solberg',
    lessonCount: 16,
    durationHours: 14,
    summary: 'Master idempotency keys, atomic transactions, rate-limiting strategies, and fault-tolerant API boundaries.',
  },
  {
    id: 'nx-futuristic-interfaces',
    title: 'Accessible Dark-Mode Interface Systems',
    track: 'Design',
    level: 'Foundation',
    instructor: 'Sora Watanabe',
    lessonCount: 10,
    durationHours: 7,
    summary: 'Craft legible high-contrast dark palettes, tabular data grids, calm micro-interactions, and keyboard flows.',
  },
  {
    id: 'nx-post-quantum-crypto',
    title: 'Applied Cryptography & Post-Quantum Readiness',
    track: 'Quantum',
    level: 'Advanced',
    instructor: 'Dr. David Alvarez',
    lessonCount: 14,
    durationHours: 11,
    summary: 'Practical guide to HMAC integrity proofs, key rotation schedules, WebCrypto APIs, and lattice-based schemes.',
  },
];

export const INITIAL_CAREERLY_JOBS: CareerlyJob[] = [
  {
    id: 'cr-appsec-lead',
    title: 'Staff Application Security Engineer',
    department: 'Security',
    location: 'London, UK',
    workMode: 'Hybrid',
    salaryRange: '$185k – $220k',
    summary: 'Own threat modeling, Firestore rules auditing, CSP hardening, and red-team exercises across core products.',
    status: 'open',
  },
  {
    id: 'cr-platform-eng',
    title: 'Senior Full-Stack Platform Engineer',
    department: 'Engineering',
    location: 'Global',
    workMode: 'Remote',
    salaryRange: '$165k – $195k',
    summary: 'Build high-reliability TypeScript APIs, React 19 interfaces, and server-verified transaction pipelines.',
    status: 'open',
  },
  {
    id: 'cr-design-systems',
    title: 'Principal Product Designer',
    department: 'Design',
    location: 'Zurich, CH',
    workMode: 'Hybrid',
    salaryRange: '$155k – $185k',
    summary: 'Lead visual direction across our multi-brand dark design system with strict WCAG AA accessibility.',
    status: 'open',
  },
  {
    id: 'cr-trust-ops',
    title: 'Security Operations & Compliance Analyst',
    department: 'Operations',
    location: 'Berlin, DE',
    workMode: 'Onsite',
    salaryRange: '$125k – $150k',
    summary: 'Monitor append-only audit streams, coordinate incident response drills, and maintain vendor risk records.',
    status: 'open',
  },
];

export const INITIAL_BITE_MENU: BiteMenuItem[] = [
  {
    id: 'bt-glazed-scallop',
    name: 'Ember-Seared Diver Scallop',
    course: 'Tasting',
    priceCents: 3800,
    dietary: 'Pescatarian',
    description: 'Charred leek ash, yuzu gel pearls, and roasted kombu reduction on volcanic stoneware.',
    available: true,
  },
  {
    id: 'bt-black-truffle-tart',
    name: 'Charcoal Sourdough & Black Truffle',
    course: 'Starters',
    priceCents: 2200,
    dietary: 'Vegan',
    description: 'Slow-fermented hearth tart with smoked cashew emulsion, shaved Périgord truffle, and sea salt.',
    available: true,
  },
  {
    id: 'bt-wagyu-shortrib',
    name: '48-Hour Glazed Short Rib',
    course: 'Mains',
    priceCents: 5600,
    dietary: 'Gluten-Free',
    description: 'Black garlic lacquer, crispy sunchoke ribbons, and charred shallot jus.',
    available: true,
  },
  {
    id: 'bt-miso-celeriac',
    name: 'Roasted Miso Celeriac Steak',
    course: 'Mains',
    priceCents: 3400,
    dietary: 'Vegan',
    description: 'White miso caramel, pickled spruce tips, toasted hazelnut crumble, and herb oil.',
    available: true,
  },
  {
    id: 'bt-obsidian-mousse',
    name: 'Smoked Sesame & Dark Cacao',
    course: 'Desserts',
    priceCents: 1900,
    dietary: 'Gluten-Free',
    description: '72% single-origin ganache, black sesame crisp, and blood-orange sorbet.',
    available: true,
  },
  {
    id: 'bt-botanical-tonic',
    name: 'Cedar & Bergamot Zero-Proof Tonic',
    course: 'Beverages',
    priceCents: 1400,
    dietary: 'Vegan',
    description: 'Distilled cedar leaf, cold-pressed bergamot, sparkling alpine mineral water.',
    available: true,
  },
];

export const SERVER_PRICE_BOOK: Record<'electrova' | 'bite', Record<string, { name: string; priceCents: number }>> = {
  electrova: Object.fromEntries(
    INITIAL_ELECTROVA_PRODUCTS.map((item) => [item.id, { name: item.name, priceCents: item.priceCents }]),
  ),
  bite: Object.fromEntries(
    INITIAL_BITE_MENU.map((item) => [item.id, { name: item.name, priceCents: item.priceCents }]),
  ),
};

export const AVAILABLE_TIME_SLOTS = ['09:00', '10:30', '12:00', '14:00', '15:30', '17:00'] as const;
export const ADMIN_BOOTSTRAP_EMAIL = 'jasserhacker2@gmail.com';
