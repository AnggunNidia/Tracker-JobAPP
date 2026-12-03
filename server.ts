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

function cleanLinkedInJobUrl(raw: string): string {
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    if (parsed.hostname.includes('linkedin.com') && parsed.pathname.includes('/jobs/view/')) {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return safe;
  } catch {
    return safe;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' '));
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

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'API Key Gemini belum dikonfigurasi. Silakan periksa panel Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Kuota Gemini API sedang mencapai batas sementara. Coba lagi beberapa saat lagi atau cek kuota/billing di panel Settings > Secrets.',
    };
  }
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('"code":403') ||
    raw.includes('"code":400')
  ) {
    return {
      status: 400,
      message: 'API Key Gemini tidak valid atau tidak memiliki izin. Silakan periksa di Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'Terjadi kendala saat memproses permintaan.',
  };
}

interface ScrapedJobSeed {
  title: string;
  company: string;
  location: string;
  workMode: string;
  source: string;
  url: string;
  postedHint: string;
  rawSnippet: string;
}

function normalizeLinkedInLocation(rawLocation: string): string {
  const primary = rawLocation.split('/')[0]?.trim() || rawLocation.trim();
  if (!primary || primary.toLowerCase() === 'remote') return 'Indonesia';
  return primary;
}

async function scrapeLinkedInJobs(
  keywords: string,
  location: string,
  workMode: string
): Promise<ScrapedJobSeed[]> {
  const params = new URLSearchParams({
    keywords,
    location: normalizeLinkedInLocation(location),
    start: '0',
  });

  if (workMode === 'Remote') params.set('f_WT', '2');
  else if (workMode === 'Hybrid') params.set('f_WT', '3');
  else if (workMode === 'On-site') params.set('f_WT', '1');

  const targetUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params.toString()}`;
  const response = await fetch(targetUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) {
    throw new Error(`LinkedIn returned HTTP ${response.status}`);
  }

  const html = await response.text();
  const cards = html.match(/<li[\s\S]*?<\/li>/g) ?? [];
  const jobs: ScrapedJobSeed[] = [];

  for (const card of cards) {
    const linkMatch =
      card.match(/<a[^>]*class="[^"]*base-card__full-link[^"]*"[^>]*href="([^"]+)"/i) ||
      card.match(/href="(https:\/\/[^"]*linkedin\.com\/jobs\/view\/[^"]+)"/i);
    const titleMatch = card.match(/<h3[^>]*class="[^"]*base-search-card__title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
    const companyMatch = card.match(/<h4[^>]*class="[^"]*base-search-card__subtitle[^"]*"[^>]*>([\s\S]*?)<\/h4>/i);
    const locMatch = card.match(/<span[^>]*class="[^"]*job-search-card__location[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const timeMatch = card.match(/<time[^>]*>([\s\S]*?)<\/time>/i);
    const dateAttrMatch = card.match(/<time[^>]*datetime="([^"]+)"/i);

    const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
    const company = companyMatch ? stripHtmlTags(companyMatch[1]) : '';
    const jobLoc = locMatch ? stripHtmlTags(locMatch[1]) : normalizeLinkedInLocation(location);
    const url = linkMatch ? cleanLinkedInJobUrl(decodeHtmlEntities(linkMatch[1])) : '';
    const timeText = timeMatch ? stripHtmlTags(timeMatch[1]) : '';
    const dateAttr = dateAttrMatch ? dateAttrMatch[1].trim() : '';
    const postedHint = timeText || dateAttr || 'Aktif';

    if (!title || !company || !url) continue;

    const inferredMode =
      workMode !== 'All'
        ? workMode
        : /remote/i.test(`${title} ${jobLoc}`)
        ? 'Remote'
        : 'Hybrid / On-site';

    jobs.push({
      title,
      company,
      location: jobLoc,
      workMode: inferredMode,
      source: 'LinkedIn',
      url,
      postedHint,
      rawSnippet: `${title} di ${company} (${jobLoc})`,
    });

    if (jobs.length >= 12) break;
  }

  return jobs;
}

async function fetchRemotiveJobs(keywords: string): Promise<ScrapedJobSeed[]> {
  try {
    const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(keywords)}&limit=6`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { jobs?: Array<Record<string, unknown>> };
    const list = Array.isArray(data.jobs) ? data.jobs : [];

    return list
      .map((item) => {
        const jobUrl = sanitizeHttpUrl(item.url);
        const title = sanitizeText(item.title, 140);
        const company = sanitizeText(item.company_name, 120);
        if (!jobUrl || !title || !company) return null;

        const tags = Array.isArray(item.tags)
          ? item.tags.filter((t): t is string => typeof t === 'string').slice(0, 8).join(', ')
          : '';
        const desc = stripHtmlTags(sanitizeText(item.description, 1500)).slice(0, 500);

        return {
          title,
          company,
          location: sanitizeText(item.candidate_required_location, 100) || 'Worldwide / Remote',
          workMode: 'Remote',
          source: 'Remotive',
          url: jobUrl,
          postedHint: sanitizeText(item.publication_date, 20).slice(0, 10) || 'Aktif',
          rawSnippet: tags ? `Tags: ${tags}. ${desc}` : desc,
        };
      })
      .filter((item): item is ScrapedJobSeed => item !== null);
  } catch {
    return [];
  }
}

function buildDeterministicMatch(
  seed: ScrapedJobSeed,
  role: string,
  skills: string[],
  mustHaveRequirements: string,
  experienceSummary: string,
  fullName: string
) {
  const haystack = `${seed.title} ${seed.company} ${seed.location} ${seed.rawSnippet}`.toLowerCase();
  const roleTokens = role
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const roleMatches = roleTokens.filter((tok) => haystack.includes(tok));
  const roleRatio = roleTokens.length > 0 ? roleMatches.length / roleTokens.length : 0.5;

  const skillAliases: Record<string, string[]> = {
    'microsoft excel': ['excel', 'spreadsheet', 'vlookup', 'xlookup', 'pivot'],
    postgresql: ['postgres', 'postgresql', 'sql'],
    sql: ['sql', 'postgresql', 'mysql', 'bigquery', 'query'],
    'power bi': ['power bi', 'powerbi', 'bi', 'dashboard', 'dax'],
    python: ['python', 'pandas', 'matplotlib'],
    'google sheets': ['google sheets', 'spreadsheet', 'apps script'],
    'data cleaning': ['data cleaning', 'cleansing', 'data quality'],
    'data validation': ['data validation', 'validasi', 'accuracy', 'reconciliation'],
    'operational reporting': ['reporting', 'laporan', 'dashboard', 'analyst'],
  };

  const matchedSkills = skills.filter((skill) => {
    const lower = skill.toLowerCase();
    const aliases = skillAliases[lower] ?? [lower];
    return aliases.some((alias) => haystack.includes(alias));
  });
  const missingSkills = skills
    .filter((skill) => !matchedSkills.includes(skill))
    .slice(0, 4);

  const scoreFromRole = Math.round(roleRatio * 60);
  const scoreFromSkills =
    skills.length > 0
      ? Math.round((matchedSkills.length / Math.min(skills.length, 6)) * 25)
      : 15;
  const sourceBonus = seed.source === 'LinkedIn' ? 12 : 10;
  const matchScore = Math.max(42, Math.min(95, scoreFromRole + scoreFromSkills + sourceBonus));

  const requirementsSummary =
    seed.rawSnippet.length > 60
      ? seed.rawSnippet.slice(0, 260)
      : `Lowongan ${seed.title} di ${seed.company} (${seed.location}). Klik Buka & Apply untuk melihat detail requirements lengkap di ${seed.source}.`;

  const verdictParts = [
    roleMatches.length > 0
      ? `Judul posisi selaras dengan target ${role}.`
      : `Posisi terkait dengan pencarian ${role}.`,
    matchedSkills.length > 0
      ? `Terdeteksi kecocokan langsung pada skill: ${matchedSkills.join(', ')}.`
      : `Perlu meninjau detail deskripsi di halaman lowongan untuk mencocokkan skill (${skills.slice(0, 4).join(', ')}).`,
    mustHaveRequirements ? `Pastikan syarat pribadimu (${mustHaveRequirements.slice(0, 90)}) terpenuhi di halaman detail.` : '',
  ].filter(Boolean);

  const candidateSign = fullName && fullName !== 'Kandidat' ? fullName : '[Nama Kamu]';
  const topSkills = (matchedSkills.length > 0 ? matchedSkills : skills).slice(0, 4).join(', ');
  const expSnippet = experienceSummary ? experienceSummary.slice(0, 160) : `pengalaman di bidang ${role}`;

  const coverLetterDraft = `Halo Tim Rekrutmen ${seed.company},\n\nSaya tertarik melamar posisi ${seed.title}. Saya memiliki keahlian di ${topSkills || role} serta latar belakang ${expSnippet}.\n\nSaya sangat antusias untuk berdiskusi lebih lanjut mengenai kontribusi yang dapat saya berikan di ${seed.company}.\n\nTerima kasih,\n${candidateSign}`;

  return {
    requirementsSummary,
    matchScore,
    matchedSkills,
    missingSkills,
    requirementVerdict: verdictParts.join(' '),
    coverLetterDraft,
  };
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    version: '2.0',
  });
});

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
    const fullName = sanitizeText(body.fullName, 80);

    if (!role) {
      res.status(400).json({ error: 'Posisi target wajib diisi sebelum mencari lowongan.' });
      return;
    }

    const searchKeywords = [role, extraKeywords].filter(Boolean).join(' ');

    const [linkedInSeeds, remotiveSeeds] = await Promise.all([
      scrapeLinkedInJobs(searchKeywords, location, workMode).catch(() => [] as ScrapedJobSeed[]),
      sourceScope === 'all' ? fetchRemotiveJobs(searchKeywords) : Promise.resolve([] as ScrapedJobSeed[]),
    ]);

    const combinedSeeds = [...linkedInSeeds, ...remotiveSeeds].slice(0, 10);

    if (combinedSeeds.length === 0) {
      res.json({
        jobs: [],
        groundingSources: [
          {
            title: `Pencarian LinkedIn: ${searchKeywords}`,
            uri: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(searchKeywords)}&location=${encodeURIComponent(normalizeLinkedInLocation(location))}`,
          },
        ],
        aiNotice: null,
      });
      return;
    }

    let enrichedByIndex = new Map<
      number,
      {
        matchScore: number;
        matchedSkills: string[];
        missingSkills: string[];
        requirementsSummary: string;
        requirementVerdict: string;
        coverLetterDraft: string;
      }
    >();
    let aiNotice: string | null = null;

    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getAiClient();
        const jobsPayload = combinedSeeds.map((job, idx) => ({
          index: idx,
          title: job.title,
          company: job.company,
          location: job.location,
          source: job.source,
          snippet: job.rawSnippet,
        }));

        const aiPromise = ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Evaluasi daftar lowongan kerja nyata berikut untuk kandidat:
- Posisi Target: ${role}
- Keahlian: ${skills.join(', ') || '-'}
- Syarat Khusus: ${mustHaveRequirements || '-'}
- Pengalaman: ${experienceSummary || '-'}

Lowongan:
${JSON.stringify(jobsPayload)}

Untuk setiap item berdasarkan "index", berikan skor kecocokan realistis (0-100), skill yang cocok, skill gap, ringkasan 1-2 kalimat, alasan kecocokan dalam Bahasa Indonesia, dan draf pesan singkat ke rekruter (3 kalimat).`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: { type: Type.INTEGER },
                  matchScore: { type: Type.INTEGER },
                  matchedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  requirementsSummary: { type: Type.STRING },
                  requirementVerdict: { type: Type.STRING },
                  coverLetterDraft: { type: Type.STRING },
                },
                required: [
                  'index',
                  'matchScore',
                  'matchedSkills',
                  'missingSkills',
                  'requirementsSummary',
                  'requirementVerdict',
                  'coverLetterDraft',
                ],
              },
            },
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('AI_ENRICHMENT_TIMEOUT')), 12000);
        });

        const aiResponse = await Promise.race([aiPromise, timeoutPromise]);

        const parsed = JSON.parse(aiResponse.text || '[]') as Array<Record<string, unknown>>;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const idx = Number(item.index);
            if (Number.isInteger(idx) && idx >= 0 && idx < combinedSeeds.length) {
              enrichedByIndex.set(idx, {
                matchScore: clampScore(item.matchScore),
                matchedSkills: sanitizeStringArray(item.matchedSkills, 10),
                missingSkills: sanitizeStringArray(item.missingSkills, 8),
                requirementsSummary: sanitizeText(item.requirementsSummary, 450),
                requirementVerdict: sanitizeText(item.requirementVerdict, 500),
                coverLetterDraft: sanitizeText(item.coverLetterDraft, 1200),
              });
            }
          }
        }
      } catch (aiErr) {
        const formatted = formatGeminiError(aiErr);
        aiNotice =
          formatted.status === 429
            ? 'Lowongan berhasil diambil langsung dari LinkedIn. Analisis AI sementara dilewati karena kuota Gemini API sedang penuh.'
            : 'Lowongan berhasil diambil langsung dari LinkedIn. Analisis AI sementara tidak tersedia (menggunakan pencocokan skill otomatis).';
      }
    }

    const jobs = combinedSeeds.map((seed, idx) => {
      const aiData = enrichedByIndex.get(idx);
      const fallback = buildDeterministicMatch(
        seed,
        role,
        skills,
        mustHaveRequirements,
        experienceSummary,
        fullName
      );

      return {
        id: `job_${Date.now()}_${idx}`,
        title: seed.title,
        company: seed.company,
        location: seed.location,
        workMode: seed.workMode,
        source: seed.source,
        url: seed.url,
        postedHint: seed.postedHint,
        requirementsSummary: aiData?.requirementsSummary || fallback.requirementsSummary,
        matchScore: aiData ? aiData.matchScore : fallback.matchScore,
        matchedSkills:
          aiData && aiData.matchedSkills.length > 0
            ? aiData.matchedSkills
            : fallback.matchedSkills,
        missingSkills:
          aiData && aiData.missingSkills.length > 0
            ? aiData.missingSkills
            : fallback.missingSkills,
        requirementVerdict: aiData?.requirementVerdict || fallback.requirementVerdict,
        coverLetterDraft: aiData?.coverLetterDraft || fallback.coverLetterDraft,
      };
    });

    jobs.sort((a, b) => b.matchScore - a.matchScore);

    const groundingSources = [
      {
        title: `LinkedIn Jobs: ${searchKeywords} (${normalizeLinkedInLocation(location)})`,
        uri: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
          searchKeywords
        )}&location=${encodeURIComponent(normalizeLinkedInLocation(location))}`,
      },
      ...(sourceScope === 'all'
        ? [
            {
              title: `Remotive Remote Jobs: ${searchKeywords}`,
              uri: `https://remotive.com/remote-jobs?search=${encodeURIComponent(searchKeywords)}`,
            },
          ]
        : []),
    ];

    res.json({
      jobs,
      groundingSources,
      aiNotice,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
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
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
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
