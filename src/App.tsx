import { useEffect, useState } from 'react';
import {
  Radar,
  Table2,
  UserCheck,
  FileSpreadsheet,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { DiscoveredJob, TrackedApplication, UserProfile } from './types';
import {
  loadApplications,
  loadProfile,
  saveApplications,
  saveProfile,
} from './utils/storage';
import { RadarView } from './components/RadarView';
import { TrackerView } from './components/TrackerView';
import { ProfileView } from './components/ProfileView';

type ActiveTab = 'radar' | 'tracker' | 'profile';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('radar');
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [applications, setApplications] = useState<TrackedApplication[]>(() =>
    loadApplications()
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveApplications(applications);
  }, [applications]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 3200);
  };

  const handleSaveJobToTracker = (job: DiscoveredJob, markApplied = false) => {
    const exists = applications.some(
      (a) =>
        a.company.toLowerCase() === job.company.toLowerCase() &&
        a.title.toLowerCase() === job.title.toLowerCase()
    );
    if (exists) {
      showToast('error', 'Lowongan ini sudah ada di Tracker.');
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const newApp: TrackedApplication = {
      id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      company: job.company,
      title: job.title,
      location: job.location,
      workMode: job.workMode,
      source: job.source,
      url: job.url,
      matchScore: job.matchScore,
      matchedSkills: job.matchedSkills,
      missingSkills: job.missingSkills,
      requirementVerdict: job.requirementVerdict,
      coverLetterDraft: job.coverLetterDraft,
      status: markApplied ? 'Applied' : 'Saved',
      addedDate: today,
      appliedDate: markApplied ? today : '',
      followUpDate: '',
      salaryNote: '',
      notes: '',
    };

    setApplications((prev) => [newApp, ...prev]);
    showToast(
      'success',
      markApplied
        ? `Tersimpan sebagai Applied: ${job.title} (${job.company})`
        : `Disimpan ke Tracker: ${job.title} (${job.company})`
    );
  };

  const handleUpdateApplication = (
    id: string,
    patch: Partial<TrackedApplication>
  ) => {
    setApplications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleAddManualApplication = (
    appData: Omit<TrackedApplication, 'id' | 'addedDate'>
  ) => {
    const newApp: TrackedApplication = {
      ...appData,
      id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      addedDate: new Date().toISOString().slice(0, 10),
    };
    setApplications((prev) => [newApp, ...prev]);
    showToast('success', `Lamaran ditambahkan: ${appData.title}`);
  };

  const handleDeleteApplication = (id: string) => {
    setApplications((prev) => prev.filter((item) => item.id !== id));
    showToast('success', 'Data lamaran dihapus dari Tracker.');
  };

  const handleExportExcel = async () => {
    if (applications.length === 0) {
      showToast('error', 'Simpan minimal 1 lowongan di Tracker sebelum export Excel.');
      return;
    }

    setIsExporting(true);
    try {
      const response = await fetch('/api/export/excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applications,
          profileName: profile.fullName || 'Kandidat',
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Gagal membuat file Excel.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `KarirRadar_Progress_Lamaran_${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast('success', 'File Excel (.xlsx) berhasil diunduh.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Gagal mengekspor file Excel.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const tabTitle: Record<ActiveTab, string> = {
    radar: 'Radar Lowongan',
    tracker: 'Tracker Lamaran',
    profile: 'Profil & Keahlian',
  };

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof Radar;
    count?: number;
  }[] = [
    { id: 'radar', label: 'Radar Lowongan', icon: Radar },
    {
      id: 'tracker',
      label: 'Tracker Lamaran',
      icon: Table2,
      count: applications.length,
    },
    { id: 'profile', label: 'Profil & Keahlian', icon: UserCheck },
  ];

  const handleNavSelect = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            KarirRadar
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <div className="text-xs font-medium text-slate-500">Target Aktif</div>
          <div className="text-sm font-semibold text-slate-900 truncate">
            {profile.targetRole || 'Belum diatur'}
          </div>
          <div className="text-xs text-slate-500 truncate">
            {profile.preferredLocation || 'Lokasi bebas'} · {profile.skills.length} skill
          </div>
          <button
            type="button"
            onClick={() => handleNavSelect('profile')}
            className="text-xs font-medium text-blue-700 hover:underline pt-1"
          >
            Edit target & keahlian
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-900/35 flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                KarirRadar
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavSelect(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-medium text-slate-500 whitespace-nowrap shrink-0">
                KarirRadar
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {tabTitle[activeTab]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || applications.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isExporting ? 'Mengekspor...' : 'Export Excel (.xlsx)'}</span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'radar' && (
            <RadarView
              profile={profile}
              applications={applications}
              onSaveJobToTracker={handleSaveJobToTracker}
              onGoToProfile={() => setActiveTab('profile')}
              onGoToTracker={() => setActiveTab('tracker')}
            />
          )}

          {activeTab === 'tracker' && (
            <TrackerView
              applications={applications}
              onUpdateApplication={handleUpdateApplication}
              onAddManualApplication={handleAddManualApplication}
              onDeleteApplication={handleDeleteApplication}
              onExportExcel={handleExportExcel}
              isExporting={isExporting}
              onGoToRadar={() => setActiveTab('radar')}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              onSaveProfile={(next) => {
                setProfile(next);
                showToast('success', 'Profil & target keahlian diperbarui.');
              }}
              onGoToRadar={() => setActiveTab('radar')}
            />
          )}
        </main>
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 text-sm"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
