import type { TrackedApplication, UserProfile } from '../types';

const PROFILE_KEY = 'karirradar_profile_v1';
const APPLICATIONS_KEY = 'karirradar_applications_v1';

export const DEFAULT_PROFILE: UserProfile = {
  fullName: 'Kandidat',
  targetRole: 'Frontend Engineer',
  preferredLocation: 'Jakarta / Remote Indonesia',
  workMode: 'Hybrid',
  expectedSalary: '',
  skills: ['React', 'TypeScript', 'Tailwind CSS', 'Next.js', 'REST API'],
  mustHaveRequirements: 'Maksimal 3 tahun pengalaman, mendukung kerja hybrid atau remote, tech stack modern.',
  experienceSummary:
    'Pengalaman membangun aplikasi web modern dengan React dan TypeScript, integrasi API, optimasi performa antarmuka, dan kolaborasi lintas tim produk.',
};

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      skills: Array.isArray(parsed.skills) ? parsed.skills.filter((s) => typeof s === 'string') : DEFAULT_PROFILE.skills,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadApplications(): TrackedApplication[] {
  try {
    const raw = localStorage.getItem(APPLICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackedApplication[]) : [];
  } catch {
    return [];
  }
}

export function saveApplications(apps: TrackedApplication[]): void {
  try {
    localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(apps));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getSafeExternalUrl(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const url = new URL(raw.trim());
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function escapeCsvField(value: unknown): string {
  const raw = typeof value === 'string' ? value : value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw.trim()) ? `'${raw.trim()}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsvFallback(applications: TrackedApplication[]): void {
  const headers = [
    'No',
    'Tanggal Simpan',
    'Perusahaan',
    'Posisi',
    'Lokasi',
    'Mode Kerja',
    'Sumber',
    'Skor Cocok (%)',
    'Status',
    'Tanggal Apply',
    'Follow Up',
    'Link Lowongan',
    'Catatan',
  ];

  const rows = applications.map((app, idx) =>
    [
      idx + 1,
      app.addedDate,
      app.company,
      app.title,
      app.location,
      app.workMode,
      app.source,
      app.matchScore,
      app.status,
      app.appliedDate || '-',
      app.followUpDate || '-',
      getSafeExternalUrl(app.url) || '-',
      app.notes,
    ]
      .map(escapeCsvField)
      .join(',')
  );

  const csvContent = '\uFEFF' + [headers.map(escapeCsvField).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `KarirRadar_Progress_Lamaran_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
