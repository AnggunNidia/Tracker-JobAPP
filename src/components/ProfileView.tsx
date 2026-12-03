import React, { useState } from 'react';
import { Plus, X, Check } from 'lucide-react';
import type { UserProfile, WorkMode } from '../types';
import { DEFAULT_PROFILE } from '../utils/storage';

interface ProfileViewProps {
  profile: UserProfile;
  onSaveProfile: (next: UserProfile) => void;
  onGoToRadar: () => void;
}

const WORK_MODES: WorkMode[] = ['All', 'Remote', 'Hybrid', 'On-site'];

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  onSaveProfile,
  onGoToRadar,
}) => {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [skillInput, setSkillInput] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleAddSkill = () => {
    const parts = skillInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const existingLower = new Set(draft.skills.map((s) => s.toLowerCase()));
    const nextSkills = [...draft.skills];
    for (const part of parts) {
      if (!existingLower.has(part.toLowerCase())) {
        nextSkills.push(part);
        existingLower.add(part.toLowerCase());
      }
    }
    setDraft({ ...draft, skills: nextSkills });
    setSkillInput('');
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    setDraft({
      ...draft,
      skills: draft.skills.filter((s) => s !== skillToRemove),
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2600);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Profil & Target Keahlian
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Data ini dipakai Radar untuk menyaring lowongan yang relevan, menghitung skor kecocokan requirements, dan menyusun draf pesan lamaran.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToRadar}
          className="px-4 py-2 text-sm font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Buka Radar Lowongan
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
      >
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Nama Lengkap
            </label>
            <input
              type="text"
              value={draft.fullName}
              onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
              placeholder="Contoh: Nidia Anggun"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Posisi Target
            </label>
            <input
              type="text"
              required
              value={draft.targetRole}
              onChange={(e) => setDraft({ ...draft, targetRole: e.target.value })}
              placeholder="Contoh: Product Manager, Data Analyst, Frontend Engineer"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Lokasi Preferensi
            </label>
            <input
              type="text"
              value={draft.preferredLocation}
              onChange={(e) => setDraft({ ...draft, preferredLocation: e.target.value })}
              placeholder="Contoh: Jakarta, Bandung, atau Remote"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Mode Kerja
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {WORK_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDraft({ ...draft, workMode: mode })}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    draft.workMode === mode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'All' ? 'Semua' : mode}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Ekspektasi Gaji (Opsional)
            </label>
            <input
              type="text"
              value={draft.expectedSalary}
              onChange={(e) => setDraft({ ...draft, expectedSalary: e.target.value })}
              placeholder="Contoh: Rp 12.000.000 - Rp 16.000.000 / bulan"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Keahlian Utama ({draft.skills.length})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Tambah keahlian (pisahkan dengan koma, lalu tekan Enter)"
                className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleAddSkill}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah
              </button>
            </div>

            {draft.skills.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {draft.skills.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => handleRemoveSkill(skill)}
                    title={`Hapus ${skill}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                  >
                    <span>{skill}</span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Belum ada keahlian ditambahkan. Masukkan minimal 3 skill utama agar pencocokan lebih akurat.
              </p>
            )}
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Syarat / Requirements yang Kamu Harapkan
            </label>
            <textarea
              rows={2}
              value={draft.mustHaveRequirements}
              onChange={(e) => setDraft({ ...draft, mustHaveRequirements: e.target.value })}
              placeholder="Contoh: Maksimal 3 tahun pengalaman, tidak wajib on-site penuh, bahasa Indonesia/Inggris, industri fintech atau SaaS."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Ringkasan Pengalaman / Cuplikan CV
            </label>
            <textarea
              rows={4}
              value={draft.experienceSummary}
              onChange={(e) => setDraft({ ...draft, experienceSummary: e.target.value })}
              placeholder="Tuliskan ringkasan pengalaman kerja, pencapaian utama, atau latar belakang pendidikan kamu untuk dipakai di draf cover letter."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 rounded-b-xl flex items-center justify-between gap-4">
          <div className="text-xs text-slate-500">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                <Check className="w-4 h-4" />
                Profil tersimpan di browser dan siap digunakan di Radar.
              </span>
            ) : (
              <span>Tersimpan otomatis secara lokal di browser kamu.</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDraft(DEFAULT_PROFILE);
                onSaveProfile(DEFAULT_PROFILE);
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2600);
              }}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Muat Ulang dari CV
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Simpan Profil
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
