import type { TrackedApplication, UserProfile } from '../types';

const PROFILE_KEY = 'karirradar_profile_v2';
const APPLICATIONS_KEY = 'karirradar_applications_v1';

export const DEFAULT_PROFILE: UserProfile = {
  fullName: 'Anggun Nidia Egianta',
  targetRole: 'Data Analyst',
  preferredLocation: 'Indonesia',
  workMode: 'All',
  expectedSalary: '',
  skills: [
    'Microsoft Excel',
    'PostgreSQL',
    'SQL',
    'Power BI',
    'DAX',
    'Python',
    'Pandas',
    'Matplotlib',
    'Google Sheets',
    'Google Apps Script',
    'SAP',
    'Data Cleaning',
    'Data Validation',
    'Pivot Table',
    'Operational Reporting',
  ],
  mustHaveRequirements:
    'Entry-level / Junior Data Analyst, Data Operations, atau Reporting Analyst (0–2 tahun pengalaman), fokus pada analisis data, validasi data, Excel/SQL/Power BI, dan pelaporan operasional.',
  experienceSummary:
    'Lulusan Matematika UIN Sultan Syarif Kasim Riau (IPK 3.40/4.00) dengan pengalaman Data Analyst Intern di PT Digital SawitPro (membangun FFB Daily Work Portal dengan Google Sheets & Apps Script, validasi data, dan pelaporan operasional) serta Accounting Intern di PT. Bhumireksa Nusa Sejati – Minamas Plantation (memproses 300+ transaksi di SAP dan rekonsiliasi laporan). Berpengalaman mengerjakan proyek analisis penjualan (2.500 transaksi di Excel), analisis risiko kredit (32.000+ data dengan PostgreSQL & Power BI/DAX), dan analisis konten Netflix (8.800+ data dengan Python & Pandas).',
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
