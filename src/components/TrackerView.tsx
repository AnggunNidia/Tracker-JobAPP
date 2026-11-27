import React, { useState } from 'react';
import {
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
  FileSpreadsheet,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type TrackedApplication,
} from '../types';
import { downloadCsvFallback, getSafeExternalUrl } from '../utils/storage';

interface TrackerViewProps {
  applications: TrackedApplication[];
  onUpdateApplication: (id: string, patch: Partial<TrackedApplication>) => void;
  onAddManualApplication: (app: Omit<TrackedApplication, 'id' | 'addedDate'>) => void;
  onDeleteApplication: (id: string) => void;
  onExportExcel: () => void;
  isExporting: boolean;
  onGoToRadar: () => void;
}

export const TrackerView: React.FC<TrackerViewProps> = ({
  applications,
  onUpdateApplication,
  onAddManualApplication,
  onDeleteApplication,
  onExportExcel,
  isExporting,
  onGoToRadar,
}) => {
  const [statusFilter, setStatusFilter] = useState<'Semua' | ApplicationStatus>('Semua');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newSource, setNewSource] = useState('LinkedIn');
  const [newUrl, setNewUrl] = useState('');
  const [newStatus, setNewStatus] = useState<ApplicationStatus>('Saved');
  const [newNotes, setNewNotes] = useState('');

  const selectedApp = applications.find((a) => a.id === selectedAppId) || null;

  const filteredApps = applications.filter((app) => {
    const matchesStatus = statusFilter === 'Semua' || app.status === statusFilter;
    const q = searchTerm.trim().toLowerCase();
    const matchesQuery =
      !q ||
      app.company.toLowerCase().includes(q) ||
      app.title.toLowerCase().includes(q) ||
      app.location.toLowerCase().includes(q) ||
      app.notes.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const appliedCount = applications.filter((a) => a.status !== 'Saved').length;
  const interviewCount = applications.filter(
    (a) =>
      a.status === 'HR Screening' ||
      a.status === 'Interview' ||
      a.status === 'Technical Test'
  ).length;
  const offerCount = applications.filter((a) => a.status === 'Offer').length;

  const getStatusTextColor = (status: ApplicationStatus) => {
    switch (status) {
      case 'Offer':
        return 'text-emerald-700';
      case 'Interview':
      case 'Technical Test':
        return 'text-amber-700';
      case 'Applied':
      case 'HR Screening':
        return 'text-blue-700';
      case 'Rejected':
        return 'text-red-700';
      default:
        return 'text-slate-700';
    }
  };

  const handleCreateManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim() || !newTitle.trim()) return;

    const today = new Date().toISOString().slice(0, 10);
    onAddManualApplication({
      company: newCompany.trim(),
      title: newTitle.trim(),
      location: newLocation.trim() || '-',
      workMode: 'Hybrid',
      source: newSource.trim() || 'LinkedIn',
      url: getSafeExternalUrl(newUrl),
      matchScore: 0,
      matchedSkills: [],
      missingSkills: [],
      requirementVerdict: '',
      coverLetterDraft: '',
      status: newStatus,
      appliedDate: newStatus === 'Saved' ? '' : today,
      followUpDate: '',
      salaryNote: '',
      notes: newNotes.trim(),
    });

    setIsAddModalOpen(false);
    setNewCompany('');
    setNewTitle('');
    setNewLocation('');
    setNewUrl('');
    setNewStatus('Saved');
    setNewNotes('');
  };

  const handleCopyDraft = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Tracker Progres Lamaran
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau setiap lamaran dari tahap simpan, apply, interview hingga offer, lalu unduh laporan Excel (.xlsx) kapan saja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => downloadCsvFallback(applications)}
            disabled={applications.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            disabled={isExporting || applications.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {isExporting ? 'Menyiapkan Excel...' : 'Export Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* 4-column Summary Grid */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Total Tercatat</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {applications.length}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Sudah Dilamar</div>
          <div className="mt-1 text-2xl font-semibold text-blue-700 font-mono tabular-nums">
            {appliedCount}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Tahap Seleksi / Interview</div>
          <div className="mt-1 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
            {interviewCount}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Offer Diterima</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {offerCount}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['Semua', ...APPLICATION_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari perusahaan atau posisi..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Manual
          </button>
        </div>
      </div>

      {/* Empty State */}
      {applications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">
              Belum ada lamaran yang dicatat
            </h2>
            <p className="text-sm text-slate-600">
              Simpan lowongan dari Radar Lowongan atau tambahkan lamaran secara manual untuk mulai melacak progres dan mengekspornya ke Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToRadar}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Cari Lowongan di Radar
            </button>
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Tambah Lamaran Manual
            </button>
          </div>
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Tidak ada data lamaran yang cocok dengan filter pencarian saat ini.
        </div>
      ) : (
        /* High-density Spreadsheet Table */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Perusahaan & Posisi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Lokasi & Sumber</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Cocok</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status Progres</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tgl Apply</th>
                  <th className="py-3 px-4 whitespace-nowrap">Catatan</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredApps.map((app) => {
                  const safeUrl = getSafeExternalUrl(app.url);
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 min-w-[220px]">
                        <div className="font-medium text-slate-900">{app.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{app.company}</div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                        <div>{app.location}</div>
                        <div className="text-slate-400 mt-0.5">
                          {app.source} · {app.workMode}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums text-xs font-medium text-slate-700">
                        {app.matchScore > 0 ? `${app.matchScore}%` : '-'}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={app.status}
                          aria-label={`Status untuk ${app.title}`}
                          onChange={(e) => {
                            const nextStatus = e.target.value as ApplicationStatus;
                            const patch: Partial<TrackedApplication> = { status: nextStatus };
                            if (nextStatus !== 'Saved' && !app.appliedDate) {
                              patch.appliedDate = new Date().toISOString().slice(0, 10);
                            }
                            onUpdateApplication(app.id, patch);
                          }}
                          className={`px-2.5 py-1 text-xs font-semibold bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 ${getStatusTextColor(
                            app.status
                          )}`}
                        >
                          {APPLICATION_STATUSES.map((st) => (
                            <option key={st} value={st} className="text-slate-900 font-normal">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <input
                          type="date"
                          value={app.appliedDate}
                          aria-label={`Tanggal apply untuk ${app.title}`}
                          onChange={(e) =>
                            onUpdateApplication(app.id, { appliedDate: e.target.value })
                          }
                          className="px-2 py-1 text-xs font-mono tabular-nums text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </td>

                      <td className="py-3 px-4 min-w-[180px]">
                        <input
                          type="text"
                          value={app.notes}
                          onChange={(e) =>
                            onUpdateApplication(app.id, { notes: e.target.value })
                          }
                          placeholder="Tulis catatan interview / kontak..."
                          className="w-full px-2.5 py-1 text-xs text-slate-700 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-blue-600 rounded-md focus:outline-none"
                        />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka halaman lowongan"
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => setSelectedAppId(app.id)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                          >
                            Detail
                          </button>

                          {confirmDeleteId === app.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteApplication(app.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors"
                            >
                              Konfirmasi Hapus
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(app.id)}
                              title="Hapus baris"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detail & Edit Slide-over */}
      {selectedApp && (
        <div className="fixed inset-0 z-40 bg-slate-900/30 flex justify-end">
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 truncate">
                  {selectedApp.title}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  {selectedApp.company} · {selectedApp.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Status Progres
                  </label>
                  <select
                    value={selectedApp.status}
                    onChange={(e) =>
                      onUpdateApplication(selectedApp.id, {
                        status: e.target.value as ApplicationStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {APPLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tanggal Follow Up
                  </label>
                  <input
                    type="date"
                    value={selectedApp.followUpDate}
                    onChange={(e) =>
                      onUpdateApplication(selectedApp.id, { followUpDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Info Gaji / Kompensasi
                </label>
                <input
                  type="text"
                  value={selectedApp.salaryNote}
                  onChange={(e) =>
                    onUpdateApplication(selectedApp.id, { salaryNote: e.target.value })
                  }
                  placeholder="Contoh: Budget Rp 15 jt net"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Catatan Progres Rekrutmen
                </label>
                <textarea
                  rows={3}
                  value={selectedApp.notes}
                  onChange={(e) =>
                    onUpdateApplication(selectedApp.id, { notes: e.target.value })
                  }
                  placeholder="Nama HR/Recruiter, hasil interview, jadwal tes..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>

              {selectedApp.requirementVerdict && (
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Catatan Kecocokan Requirements ({selectedApp.matchScore}%)
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {selectedApp.requirementVerdict}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Draf Pesan / Cover Letter
                  </label>
                  {selectedApp.coverLetterDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyDraft(selectedApp.id, selectedApp.coverLetterDraft)
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                    >
                      {copiedId === selectedApp.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={selectedApp.coverLetterDraft}
                  onChange={(e) =>
                    onUpdateApplication(selectedApp.id, {
                      coverLetterDraft: e.target.value,
                    })
                  }
                  placeholder="Draf pesan ke rekruter..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              {getSafeExternalUrl(selectedApp.url) ? (
                <a
                  href={getSafeExternalUrl(selectedApp.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
                >
                  <span>Buka Link Lowongan</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/35 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Tambah Lamaran Secara Manual
              </h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateManual} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Perusahaan *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Nama perusahaan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Posisi *
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Nama posisi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="Jakarta / Remote"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sumber
                  </label>
                  <input
                    type="text"
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value)}
                    placeholder="LinkedIn"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Awal
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as ApplicationStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {APPLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Link Lowongan (Opsional)
                </label>
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://www.linkedin.com/jobs/view/..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Opsional: nama rekruter atau info tambahan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Simpan ke Tracker
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
