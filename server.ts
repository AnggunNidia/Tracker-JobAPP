import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import ExcelJS from 'exceljs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeText(raw: unknown, maxLen = 4000): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeStringArray(raw: unknown, maxItems = 25): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeExcelCell(value: unknown): string {
  const str = typeof value === 'string' ? value : value == null ? '' : String(value);
  const trimmed = str.trim();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function clampScore(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function extractJsonArrayFromText(text: string): unknown[] {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
    return [];
  }

  try {
    const parsed = JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.post('/api/jobs/search', async (req, res) => {
  try {
    const body = req.body ?? {};
    const role = sanitizeText(body.role, 120);
    const location = sanitizeText(body.location, 120) || 'Indonesia';
    const workMode = sanitizeText(body.workMode, 40) || 'All';
    const sourceScope = body.sourceScope === 'all' ? 'all' : 'linkedin';
    const skills = sanitizeStringArray(body.skills, 25);
    const mustHaveRequirements = sanitizeText(body.mustHaveRequirements, 600);
    const experienceSummary = sanitizeText(body.experienceSummary, 1200);
    const extraKeywords = sanitizeText(body.extraKeywords, 150);

    if (!role) {
      res.status(400).json({ error: 'Posisi target wajib diisi sebelum mencari lowongan.' });
      return;
    }

    const ai = getAiClient();

    const sourceInstruction =
      sourceScope === 'linkedin'
        ? 'Prioritaskan pencarian lowongan kerja aktif dari LinkedIn (site:linkedin.com/jobs) dan sertakan link langsung halaman lowongan LinkedIn apabila ditemukan di hasil pencarian.'
        : 'Cari lowongan kerja aktif dari LinkedIn (linkedin.com/jobs) maupun portal karir terkemuka lainnya (seperti JobStreet, Kalibrr, Glints, Tech in Asia, atau halaman karir resmi perusahaan).';

    const prompt = `Kamu adalah asisten riset lowongan kerja profesional.
Tugas: Gunakan Google Search untuk mencari 6 sampai 8 lowongan kerja nyata dan relevan yang sesuai dengan profil kandidat berikut.

Profil Kandidat:
- Posisi Target: ${role}
- Lokasi Preferensi: ${location}
- Mode Kerja: ${workMode === 'All' ? 'Bebas (Remote/Hybrid/On-site)' : workMode}
- Keahlian Utama: ${skills.length > 0 ? skills.join(', ') : 'Tidak dirinci'}
- Syarat Khusus / Requirements yang Diinginkan: ${mustHaveRequirements || 'Sesuai standar posisi'}
- Ringkasan Pengalaman: ${experienceSummary || 'Tidak dirinci'}
- Kata Kunci Tambahan: ${extraKeywords || '-'}

Instruksi Pencarian:
${sourceInstruction}
Evaluasi kecocokan requirements masing-masing lowongan terhadap keahlian kandidat secara objektif.
Buat juga draf pesan lamaran / cover letter singkat (3-4 kalimat, profesional, siap pakai) untuk masing-masing lowongan.

Format Output:
Kembalikan HANYA sebuah JSON array valid (boleh dibungkus \`\`\`json ... \`\`\`) berisi objek dengan field persis berikut:
[
  {
    "title": "Nama posisi lowongan",
    "company": "Nama perusahaan",
    "location": "Kota / Negara",
    "workMode": "Remote | Hybrid | On-site",
    "source": "LinkedIn | Glints | Kalibrr | JobStreet | Career Page",
    "url": "URL halaman lowongan yang valid dari hasil pencarian (https://...)",
    "postedHint": "Contoh: Baru-baru ini / 2 hari lalu / Aktif",
    "requirementsSummary": "Ringkasan 2 kalimat tentang requirement utama lowongan ini",
    "matchScore": 85,
    "matchedSkills": ["Skill 1", "Skill 2"],
    "missingSkills": ["Skill yang belum ada di profil"],
    "requirementVerdict": "Alasan singkat mengapa lowongan ini cocok atau kurang cocok dengan profil kandidat",
    "coverLetterDraft": "Draf pesan singkat untuk rekruter / cover letter"
  }
]`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = response.text ?? '';
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

    const groundingSources = groundingChunks
      .map((chunk) => {
        const uri = sanitizeHttpUrl(chunk.web?.uri);
        const title = sanitizeText(chunk.web?.title, 180) || 'Sumber Pencarian';
        return uri ? { title, uri } : null;
      })
      .filter((item): item is { title: string; uri: string } => item !== null);

    const parsedItems = extractJsonArrayFromText(rawText);

    const jobs = parsedItems.map((item, idx) => {
      const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const title = sanitizeText(record.title, 140) || role;
      const company = sanitizeText(record.company, 120) || 'Perusahaan';
      const jobLocation = sanitizeText(record.location, 100) || location;
      const rawUrl = sanitizeHttpUrl(record.url);

      const fallbackSearchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
        `${title} ${company}`
      )}&location=${encodeURIComponent(location)}`;

      return {
        id: `job_${Date.now()}_${idx}`,
        title,
        company,
        location: jobLocation,
        workMode: sanitizeText(record.workMode, 40) || 'Hybrid',
        source: sanitizeText(record.source, 60) || (sourceScope === 'linkedin' ? 'LinkedIn' : 'Web'),
        url: rawUrl || fallbackSearchUrl,
        postedHint: sanitizeText(record.postedHint, 60) || 'Terbaru',
        requirementsSummary: sanitizeText(record.requirementsSummary, 500) || '-',
        matchScore: clampScore(record.matchScore),
        matchedSkills: sanitizeStringArray(record.matchedSkills, 12),
        missingSkills: sanitizeStringArray(record.missingSkills, 10),
        requirementVerdict: sanitizeText(record.requirementVerdict, 500) || '-',
        coverLetterDraft: sanitizeText(record.coverLetterDraft, 1200) || '',
      };
    });

    res.json({
      jobs,
      groundingSources,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mencari lowongan kerja.';
    const status = message.includes('GEMINI_API_KEY') ? 500 : 502;
    res.status(status).json({ error: message });
  }
});

app.post('/api/jobs/analyze', async (req, res) => {
  try {
    const body = req.body ?? {};
    const jobTitle = sanitizeText(body.jobTitle, 140);
    const company = sanitizeText(body.company, 120);
    const jobDescription = sanitizeText(body.jobDescription, 6000);
    const jobUrl = sanitizeHttpUrl(body.jobUrl);
    const profile = (body.profile && typeof body.profile === 'object' ? body.profile : {}) as Record<string, unknown>;

    const targetRole = sanitizeText(profile.targetRole, 120);
    const skills = sanitizeStringArray(profile.skills, 25);
    const mustHaveRequirements = sanitizeText(profile.mustHaveRequirements, 600);
    const experienceSummary = sanitizeText(profile.experienceSummary, 1500);

    if (!jobTitle || !jobDescription) {
      res.status(400).json({ error: 'Judul posisi dan deskripsi/requirements lowongan wajib diisi.' });
      return;
    }

    const ai = getAiClient();

    const prompt = `Analisis kecocokan lowongan kerja berikut terhadap profil kandidat, lalu buatkan draf pesan lamaran yang personal dan profesional.

Lowongan:
- Posisi: ${jobTitle}
- Perusahaan: ${company || 'Tidak disebutkan'}
- Link: ${jobUrl || '-'}
- Deskripsi & Requirements:
${jobDescription}

Profil Kandidat:
- Posisi Target: ${targetRole || jobTitle}
- Keahlian: ${skills.join(', ') || '-'}
- Syarat Pribadi yang Diinginkan: ${mustHaveRequirements || '-'}
- Pengalaman: ${experienceSummary || '-'}

Gunakan Bahasa Indonesia yang jelas untuk analisis dan ringkasan, dan sesuaikan bahasa draf lamaran dengan bahasa yang dipakai pada deskripsi lowongan (Indonesia atau Inggris).`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchScore: {
              type: Type.INTEGER,
              description: 'Skor kecocokan 0 sampai 100 berdasarkan irisan keahlian dan pengalaman.',
            },
            matchedSkills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Daftar keahlian kandidat yang cocok dengan requirement lowongan.',
            },
            missingSkills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Requirement lowongan yang belum tercantum di profil kandidat.',
            },
            requirementsSummary: {
              type: Type.STRING,
              description: 'Ringkasan requirement inti lowongan dalam 2 kalimat.',
            },
            requirementVerdict: {
              type: Type.STRING,
              description: 'Evaluasi singkat kecocokan lowongan dan saran penekanan saat melamar.',
            },
            coverLetterDraft: {
              type: Type.STRING,
              description: 'Draf pesan singkat untuk rekruter atau cover letter 3-5 kalimat siap kirim.',
            },
          },
          required: [
            'matchScore',
            'matchedSkills',
            'missingSkills',
            'requirementsSummary',
            'requirementVerdict',
            'coverLetterDraft',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as Record<string, unknown>;
    res.json({
      matchScore: clampScore(parsed.matchScore),
      matchedSkills: sanitizeStringArray(parsed.matchedSkills, 15),
      missingSkills: sanitizeStringArray(parsed.missingSkills, 12),
      requirementsSummary: sanitizeText(parsed.requirementsSummary, 500),
      requirementVerdict: sanitizeText(parsed.requirementVerdict, 600),
      coverLetterDraft: sanitizeText(parsed.coverLetterDraft, 1500),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menganalisis kecocokan lowongan.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/export/excel', async (req, res) => {
  try {
    const body = req.body ?? {};
    const rawApps = Array.isArray(body.applications) ? body.applications.slice(0, 500) : [];
    const profileName = sanitizeText(body.profileName, 80) || 'Kandidat';

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'KarirRadar';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Progress Lamaran', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'Tanggal Simpan', key: 'addedDate', width: 15 },
      { header: 'Perusahaan', key: 'company', width: 24 },
      { header: 'Posisi', key: 'title', width: 30 },
      { header: 'Lokasi', key: 'location', width: 20 },
      { header: 'Mode Kerja', key: 'workMode', width: 13 },
      { header: 'Sumber', key: 'source', width: 14 },
      { header: 'Skor Cocok (%)', key: 'matchScore', width: 15 },
      { header: 'Status', key: 'status', width: 17 },
      { header: 'Tanggal Apply', key: 'appliedDate', width: 15 },
      { header: 'Follow Up', key: 'followUpDate', width: 15 },
      { header: 'Link Lowongan', key: 'url', width: 38 },
      { header: 'Skill Cocok', key: 'matchedSkills', width: 28 },
      { header: 'Catatan Progres', key: 'notes', width: 36 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F172A' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
      };
    });

    const statusColors: Record<string, string> = {
      Saved: 'FF475569',
      Applied: 'FF1D4ED8',
      'HR Screening': 'FF0284C7',
      Interview: 'FFD97706',
      'Technical Test': 'FF7C3AED',
      Offer: 'FF16A34A',
      Rejected: 'FFDC2626',
    };

    const statusCounts: Record<string, number> = {
      Saved: 0,
      Applied: 0,
      'HR Screening': 0,
      Interview: 0,
      'Technical Test': 0,
      Offer: 0,
      Rejected: 0,
    };

    let scoreSum = 0;

    rawApps.forEach((rawItem: unknown, idx: number) => {
      const appItem = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
      const status = sanitizeText(appItem.status, 40) || 'Saved';
      const matchScore = clampScore(appItem.matchScore);
      const safeUrl = sanitizeHttpUrl(appItem.url);

      if (status in statusCounts) {
        statusCounts[status] += 1;
      } else {
        statusCounts[status] = 1;
      }
      scoreSum += matchScore;

      const row = sheet.addRow({
        no: idx + 1,
        addedDate: sanitizeExcelCell(appItem.addedDate),
        company: sanitizeExcelCell(appItem.company),
        title: sanitizeExcelCell(appItem.title),
        location: sanitizeExcelCell(appItem.location),
        workMode: sanitizeExcelCell(appItem.workMode),
        source: sanitizeExcelCell(appItem.source),
        matchScore,
        status: sanitizeExcelCell(status),
        appliedDate: sanitizeExcelCell(appItem.appliedDate || '-'),
        followUpDate: sanitizeExcelCell(appItem.followUpDate || '-'),
        url: safeUrl ? { text: safeUrl, hyperlink: safeUrl } : '-',
        matchedSkills: sanitizeExcelCell(sanitizeStringArray(appItem.matchedSkills, 12).join(', ')),
        notes: sanitizeExcelCell(appItem.notes),
      });

      row.height = 22;
      row.eachCell((cell) => {
        cell.alignment = { vertical: 'middle', wrapText: false };
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });

      const statusCell = row.getCell('status');
      const argb = statusColors[status] || 'FF334155';
      statusCell.font = { bold: true, color: { argb } };

      const scoreCell = row.getCell('matchScore');
      scoreCell.alignment = { vertical: 'middle', horizontal: 'right' };

      if (safeUrl) {
        const urlCell = row.getCell('url');
        urlCell.font = { color: { argb: 'FF1D4ED8' }, underline: true };
      }
    });

    sheet.autoFilter = {
      from: 'A1',
      to: `N${Math.max(1, rawApps.length + 1)}`,
    };

    const summarySheet = workbook.addWorksheet('Ringkasan Pipeline');
    summarySheet.columns = [
      { header: 'Metrik Pipeline', key: 'metric', width: 30 },
      { header: 'Nilai', key: 'value', width: 22 },
    ];
    const sumHeader = summarySheet.getRow(1);
    sumHeader.height = 26;
    sumHeader.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      cell.alignment = { vertical: 'middle' };
    });

    const avgScore = rawApps.length > 0 ? Math.round(scoreSum / rawApps.length) : 0;
    const summaryRows = [
      { metric: 'Nama Kandidat', value: sanitizeExcelCell(profileName) },
      { metric: 'Tanggal Export', value: new Date().toISOString().slice(0, 10) },
      { metric: 'Total Lowongan Tercatat', value: rawApps.length },
      { metric: 'Rata-rata Skor Kecocokan (%)', value: avgScore },
      ...Object.entries(statusCounts).map(([label, count]) => ({
        metric: `Status: ${label}`,
        value: count,
      })),
    ];

    summaryRows.forEach((item) => {
      const r = summarySheet.addRow(item);
      r.height = 22;
      r.eachCell((cell) => {
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="KarirRadar_Progress_Lamaran_${dateStamp}.xlsx"`
    );
    res.send(Buffer.from(buffer));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal membuat file Excel.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KarirRadar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
