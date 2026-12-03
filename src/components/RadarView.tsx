import React, { useState } from 'react';
import {
  Search,
  ExternalLink,
  BookmarkPlus,
  Check,
  FileText,
  Copy,
  X,
  SlidersHorizontal,
  AlertCircle,
} from 'lucide-react';
import type {
  DiscoveredJob,
  GroundingSource,
  SourceScope,
  TrackedApplication,
  UserProfile,
} from '../types';
import { getSafeExternalUrl } from '../utils/storage';

interface RadarViewProps {
  profile: UserProfile;
  applications: TrackedApplication[];
  onSaveJobToTracker: (job: DiscoveredJob, markApplied?: boolean) => void;
  onGoToProfile: () => void;
  onGoToTracker: () => void;
}

export const RadarView: React.FC<RadarViewProps> = ({
  profile,
  applications,
  onSaveJobToTracker,
  onGoToProfile,
  onGoToTracker,
}) => {
  const [roleQuery, setRoleQuery] = useState(profile.targetRole);
  const [locationQuery, setLocationQuery] = useState(profile.preferredLocation);
  const [sourceScope, setSourceScope] = useState<SourceScope>('linkedin');
  const [extraKeywords, setExtraKeywords] = useState('');

  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [results, setResults] = useState<DiscoveredJob[]>([]);
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [minScoreFilter, setMinScoreFilter] = useState<number>(0);

  const [selectedJob, setSelectedJob] = useState<DiscoveredJob | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualCompany, setManualCompany] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualLocation, setManualLocation] = useState(profile.preferredLocation);
  const [manualDescription, setManualDescription] = useState('');
  const [isAnalyzingManual, setIsAnalyzingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);

  const trackedKeys = new Set(
    applications.map((a) => `${a.company.toLowerCase()}::${a.title.toLowerCase()}`)
  );

  const isJobSaved = (job: DiscoveredJob) =>
    trackedKeys.has(`${job.company.toLowerCase()}::${job.title.toLowerCase()}`);

  const parseJsonSafely = async (response: Response) => {
    const rawText = await response.text();
    if (!rawText.trim()) {
      throw new Error(`Server tidak mengembalikan data (HTTP ${response.status}). Silakan coba lagi.`);
    }
    try {
      return JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new Error(`Respons server tidak valid (HTTP ${response.status}). Silakan coba lagi.`);
    }
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = roleQuery.trim() || profile.targetRole.trim();
    if (!target) {
      setSearchError('Masukkan posisi target terlebih dahulu.');
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    setAiNotice(null);
    setHasSearched(true);

    try {
      const response = await fetch('/api/jobs/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: target,
          location: locationQuery.trim() || profile.preferredLocation,
          workMode: profile.workMode,
          sourceScope,
          skills: profile.skills,
          mustHaveRequirements: profile.mustHaveRequirements,
          experienceSummary: profile.experienceSummary,
          extraKeywords: extraKeywords.trim(),
          fullName: profile.fullName,
        }),
      });

      const data = await parseJsonSafely(response);
      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Gagal mencari lowongan kerja.'
        );
      }

      setResults(Array.isArray(data.jobs) ? (data.jobs as DiscoveredJob[]) : []);
      setGroundingSources(
        Array.isArray(data.groundingSources) ? (data.groundingSources as GroundingSource[]) : []
      );
      setAiNotice(typeof data.aiNotice === 'string' ? data.aiNotice : null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mencari lowongan.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleAnalyzeManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualDescription.trim()) {
      setManualError('Judul posisi dan deskripsi requirements lowongan wajib diisi.');
      return;
    }

    setIsAnalyzingManual(true);
    setManualError(null);

    try {
      const response = await fetch('/api/jobs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: manualTitle.trim(),
          company: manualCompany.trim() || 'Perusahaan',
          jobUrl: manualUrl.trim(),
          jobDescription: manualDescription.trim(),
          profile,
        }),
      });

      const data = await parseJsonSafely(response);
      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Gagal menganalisis lowongan.'
        );
      }

      const analyzedJob: DiscoveredJob = {
        id: `manual_${Date.now()}`,
        title: manualTitle.trim(),
        company: manualCompany.trim() || 'Perusahaan',
        location: manualLocation.trim() || profile.preferredLocation,
        workMode: profile.workMode === 'All' ? 'Hybrid' : profile.workMode,
        source: manualUrl.includes('linkedin.com') ? 'LinkedIn' : 'Manual Paste',
        url: getSafeExternalUrl(manualUrl) || 'https://www.linkedin.com/jobs/',
        postedHint: 'Analisa Manual',
        requirementsSummary:
          typeof data.requirementsSummary === 'string' ? data.requirementsSummary : '-',
        matchScore: Number(data.matchScore) || 0,
        matchedSkills: Array.isArray(data.matchedSkills) ? (data.matchedSkills as string[]) : [],
        missingSkills: Array.isArray(data.missingSkills) ? (data.missingSkills as string[]) : [],
        requirementVerdict:
          typeof data.requirementVerdict === 'string' ? data.requirementVerdict : '-',
        coverLetterDraft:
          typeof data.coverLetterDraft === 'string' ? data.coverLetterDraft : '',
      };

      setResults((prev) => [analyzedJob, ...prev]);
      setHasSearched(true);
      setSelectedJob(analyzedJob);
      setIsManualModalOpen(false);
      setManualTitle('');
      setManualCompany('');
      setManualUrl('');
      setManualDescription('');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Gagal menganalisis deskripsi lowongan.');
    } finally {
      setIsAnalyzingManual(false);
    }
  };

  const handleCopyDraft = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback not critical
    }
  };

  const filteredResults = results.filter((job) => job.matchScore >= minScoreFilter);

  const getScoreColorClass = (score: number) => {
    if (score >= 75) return 'text-emerald-700';
    if (score >= 50) return 'text-amber-700';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Radar Pencarian Lowongan
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Cari lowongan publik yang relevan, ukur kecocokan requirements terhadap {profile.skills.length} keahlian di profilmu, lalu simpan ke Tracker.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsManualModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4" />
            Analisa JD / Link LinkedIn
          </button>
          <button
            type="button"
            onClick={onGoToProfile}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Ubah Skill Profil
          </button>
        </div>
      </div>

      {/* Search Bar Container */}
      <form
        onSubmit={handleSearch}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Posisi Target
            </label>
            <input
              type="text"
              value={roleQuery}
              onChange={(e) => setRoleQuery(e.target.value)}
              placeholder="Contoh: Frontend Engineer"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Lokasi
            </label>
            <input
              type="text"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              placeholder="Jakarta / Remote"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Kata Kunci Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={extraKeywords}
              onChange={(e) => setExtraKeywords(e.target.value)}
              placeholder="Contoh: Fintech, B2B, Junior"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={isSearching}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              {isSearching ? 'Mencari...' : 'Cari'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500">Sumber Pencarian:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSourceScope('linkedin')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceScope === 'linkedin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Fokus LinkedIn
              </button>
              <button
                type="button"
                onClick={() => setSourceScope('all')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceScope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                LinkedIn + Portal Lain
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <span>Filter Skor Minimum:</span>
            <select
              value={minScoreFilter}
              onChange={(e) => setMinScoreFilter(Number(e.target.value))}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            >
              <option value={0}>Semua (0%+)</option>
              <option value={50}>50%+ Cocok</option>
              <option value={70}>70%+ Sangat Cocok</option>
              <option value={80}>80%+ Prioritas</option>
            </select>
          </div>
        </div>
      </form>

      {searchError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Pencarian belum berhasil</p>
            <p className="mt-0.5 text-red-700">{searchError}</p>
          </div>
        </div>
      )}

      {aiNotice && !searchError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs sm:text-sm text-amber-900">
          {aiNotice}
        </div>
      )}

      {/* Loading Skeleton */}
      {isSearching && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2.5 flex-1">
                <div className="h-4 bg-slate-200 rounded w-1/3" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-3 bg-slate-100 rounded w-3/4" />
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="h-8 w-20 bg-slate-100 rounded-lg" />
                <div className="h-9 w-28 bg-slate-200 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty Before First Search */}
      {!isSearching && !hasSearched && results.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
            <Search className="w-5 h-5" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">
              Siap memindai lowongan yang sesuai keahlian kamu
            </h2>
            <p className="text-sm text-slate-600">
              Klik Cari untuk menemukan listing aktif sesuai posisi <span className="font-medium text-slate-800">{roleQuery || profile.targetRole}</span>, atau tempel langsung deskripsi lowongan dari LinkedIn untuk dianalisis kecocokannya.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleSearch()}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Mulai Cari Lowongan
            </button>
            <button
              type="button"
              onClick={() => setIsManualModalOpen(true)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Analisa dari Link / Teks LinkedIn
            </button>
          </div>
        </div>
      )}

      {/* No Results After Search */}
      {!isSearching && hasSearched && filteredResults.length === 0 && !searchError && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            Tidak ada lowongan yang memenuhi filter saat ini.
          </p>
          <p className="text-sm text-slate-600">
            Coba turunkan filter skor minimum, ganti sumber ke LinkedIn + Portal Lain, atau perluas kata kunci posisi.
          </p>
        </div>
      )}

      {/* Results List */}
      {!isSearching && filteredResults.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Menampilkan {filteredResults.length} dari {results.length} lowongan ditemukan
            </span>
            <button
              type="button"
              onClick={onGoToTracker}
              className="text-blue-700 hover:underline font-medium"
            >
              Lihat Tracker ({applications.length})
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {filteredResults.map((job) => {
              const saved = isJobSaved(job);
              const safeUrl = getSafeExternalUrl(job.url);

              return (
                <div
                  key={job.id}
                  className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-start justify-between gap-5"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="text-base font-semibold text-slate-900">
                        {job.title}
                      </h3>
                      <span className="text-sm font-medium text-slate-700">
                        {job.company}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span>{job.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.location}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.workMode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.postedHint}</span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">
                      {job.requirementsSummary}
                    </p>

                    <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="text-slate-700">
                        <span className="font-medium text-slate-900">Cocok:</span>{' '}
                        {job.matchedSkills.length > 0 ? job.matchedSkills.join(', ') : '-'}
                      </span>
                      {job.missingSkills.length > 0 && (
                        <span className="text-slate-500">
                          <span className="font-medium text-slate-700">Gap:</span>{' '}
                          {job.missingSkills.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
                    <div className="text-left lg:text-right">
                      <div className={`text-lg font-semibold font-mono tabular-nums ${getScoreColorClass(job.matchScore)}`}>
                        {job.matchScore}% Cocok
                      </div>
                      <div className="text-xs text-slate-500">
                        {job.matchScore >= 75
                          ? 'Kecocokan tinggi'
                          : job.matchScore >= 50
                          ? 'Kecocokan sedang'
                          : 'Perlu penyesuaian'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        Detail & Draf
                      </button>

                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (!saved) {
                              onSaveJobToTracker(job, true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Buka & Apply</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        disabled={saved}
                        onClick={() => onSaveJobToTracker(job, false)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          saved
                            ? 'text-emerald-700 bg-emerald-50 cursor-default'
                            : 'text-white bg-slate-900 hover:bg-slate-800'
                        }`}
                      >
                        {saved ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Tersimpan</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>Simpan</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {groundingSources.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Sumber Pencarian Web Terverifikasi
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {groundingSources.slice(0, 8).map((src, idx) => (
                  <a
                    key={`${src.uri}-${idx}`}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline truncate max-w-xs"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Detail & Cover Letter Drawer */}
      {selectedJob && (
        <div className="fixed inset-0 z-40 bg-slate-900/30 flex justify-end">
          <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 truncate">
                  {selectedJob.title}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  {selectedJob.company} · {selectedJob.location} · {selectedJob.source}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                aria-label="Tutup panel"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <div>
                  <div className="text-xs font-medium text-slate-500">Skor Kecocokan</div>
                  <div className={`text-2xl font-semibold font-mono tabular-nums ${getScoreColorClass(selectedJob.matchScore)}`}>
                    {selectedJob.matchScore}%
                  </div>
                </div>
                {getSafeExternalUrl(selectedJob.url) && (
                  <a
                    href={getSafeExternalUrl(selectedJob.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (!isJobSaved(selectedJob)) {
                        onSaveJobToTracker(selectedJob, true);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Buka Halaman Apply</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Evaluasi Kecocokan Requirements</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {selectedJob.requirementVerdict}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-1.5">Keahlian yang Cocok</h4>
                  <p className="text-sm text-slate-600">
                    {selectedJob.matchedSkills.length > 0
                      ? selectedJob.matchedSkills.join(', ')
                      : 'Belum terdeteksi'}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-1.5">Gap / Perlu Disiapkan</h4>
                  <p className="text-sm text-slate-600">
                    {selectedJob.missingSkills.length > 0
                      ? selectedJob.missingSkills.join(', ')
                      : 'Tidak ada gap utama'}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Draf Pesan Rekruter / Cover Letter
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopyDraft(selectedJob.id, selectedJob.coverLetterDraft)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                  >
                    {copiedId === selectedJob.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Draf</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={6}
                  value={selectedJob.coverLetterDraft}
                  className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 leading-relaxed focus:outline-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isJobSaved(selectedJob)}
                onClick={() => onSaveJobToTracker(selectedJob, false)}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-emerald-700 rounded-lg transition-colors"
              >
                {isJobSaved(selectedJob) ? 'Sudah di Tracker' : 'Simpan ke Tracker'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual LinkedIn JD Analyzer Modal */}
      {isManualModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/35 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Analisa Lowongan dari LinkedIn / Portal Lain
              </h2>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAnalyzeManual} className="p-6 space-y-4">
              {manualError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {manualError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Posisi Lowongan *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Contoh: Product Analyst"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Perusahaan
                  </label>
                  <input
                    type="text"
                    value={manualCompany}
                    onChange={(e) => setManualCompany(e.target.value)}
                    placeholder="Contoh: PT Teknologi Nusantara"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Link Lowongan LinkedIn (Opsional)
                  </label>
                  <input
                    type="url"
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/jobs/view/..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={manualLocation}
                    onChange={(e) => setManualLocation(e.target.value)}
                    placeholder="Jakarta / Remote"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tempel Deskripsi & Requirements Lowongan *
                </label>
                <textarea
                  required
                  rows={5}
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder="Salin dan tempel bagian Job Description / Requirements dari LinkedIn di sini..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isAnalyzingManual}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                >
                  {isAnalyzingManual ? 'Menganalisis...' : 'Analisa & Buat Draf'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
