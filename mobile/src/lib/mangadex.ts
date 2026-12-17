import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';
import {
  LanguagePref,
  LatestChapterInfo,
  MangaDexChapterItem,
  MangaDexSearchResult,
} from '../types/manga';

const MANGADEX_API = 'https://api.mangadex.org';
const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'MangaTrackerMobileApp/2.0',
};

export function parseLanguagePref(pref?: string | null): string[] {
  const parts = (pref || 'en')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s === 'en' || s === 'fr');
  return parts.length > 0 ? Array.from(new Set(parts)) : ['en'];
}

export function formatLanguageLabel(pref?: string | null): string {
  const list = parseLanguagePref(pref);
  if (list.length === 2) return 'EN + FR';
  return list[0].toUpperCase();
}

export function parseChapterNum(value?: string | null): number {
  if (!value) return -1;
  const n = Number.parseFloat(String(value).trim());
  return Number.isFinite(n) ? n : -1;
}

function pickLocalizedText(map?: Record<string, string>): string {
  if (!map) return '';
  return map.en || map['ja-ro'] || map.fr || Object.values(map)[0] || '';
}

function extractCoverUrl(manga: any): string | null {
  const coverRel = manga.relationships?.find((rel: any) => rel.type === 'cover_art');
  const fileName = coverRel?.attributes?.fileName;
  if (!fileName) return null;
  return `https://uploads.mangadex.org/covers/${manga.id}/${fileName}.256.jpg`;
}

function buildChapterUrl(ch: any): string {
  const externalUrl = ch.attributes?.externalUrl;
  if (externalUrl && typeof externalUrl === 'string' && externalUrl.startsWith('http')) {
    return externalUrl;
  }
  return `https://mangadex.org/chapter/${ch.id}`;
}

export async function searchMangas(
  query: string,
  languagePref: LanguagePref = 'en'
): Promise<MangaDexSearchResult[]> {
  const params = new URLSearchParams({
    limit: '25',
    'includes[]': 'cover_art',
  });

  const trimmed = query.trim();
  if (trimmed.length > 0) {
    params.set('title', trimmed);
    params.set('order[relevance]', 'desc');
  } else {
    params.set('order[followedCount]', 'desc');
  }

  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  for (const lang of parseLanguagePref(languagePref)) {
    params.append('availableTranslatedLanguage[]', lang);
  }

  const res = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
    headers: HEADERS,
  });

  if (!res.ok) {
    throw new Error(`Erreur MangaDex (${res.status})`);
  }

  const json = await res.json();
  const list = json.data || [];

  return list.map((item: any) => ({
    mangadexId: item.id,
    title: pickLocalizedText(item.attributes?.title) || 'Sans titre',
    description: pickLocalizedText(item.attributes?.description) || '',
    status: item.attributes?.status || 'unknown',
    coverUrl: extractCoverUrl(item),
  }));
}

export async function fetchLatestChapter(
  mangadexId: string,
  languagePref: LanguagePref = 'en'
): Promise<LatestChapterInfo | null> {
  const params = new URLSearchParams({
    limit: '15',
    includeFuturePublishAt: '0',
    'order[readableAt]': 'desc',
  });
  for (const lang of parseLanguagePref(languagePref)) {
    params.append('translatedLanguage[]', lang);
  }

  const res = await fetch(`${MANGADEX_API}/manga/${mangadexId}/feed?${params.toString()}`, {
    headers: HEADERS,
  });

  if (!res.ok) {
    throw new Error(`Impossible de récupérer les chapitres (${res.status})`);
  }

  const json = await res.json();
  const chapters: any[] = json.data || [];
  if (chapters.length === 0) return null;

  const sorted = [...chapters].sort((a, b) => {
    const numA = parseChapterNum(a.attributes?.chapter);
    const numB = parseChapterNum(b.attributes?.chapter);
    if (numA >= 0 && numB >= 0 && numA !== numB) return numB - numA;
    return (
      new Date(b.attributes?.readableAt || b.attributes?.publishAt || 0).getTime() -
      new Date(a.attributes?.readableAt || a.attributes?.publishAt || 0).getTime()
    );
  });

  const latest = sorted[0];
  const rawNum = latest.attributes?.chapter;
  return {
    mangadexChapterId: latest.id,
    chapterNumber: rawNum && String(rawNum).trim() !== '' ? String(rawNum).trim() : 'Oneshot',
    chapterTitle: latest.attributes?.title || null,
    chapterUrl: buildChapterUrl(latest),
    publishAt: latest.attributes?.readableAt || latest.attributes?.publishAt || new Date().toISOString(),
    language: latest.attributes?.translatedLanguage || 'en',
  };
}

/**
 * Fetches all available chapters for a manga from MangaDex (paginated up to 1500),
 * deduplicated by chapter number and returned sorted ascending (Ch. 1 -> latest).
 */
export async function fetchAllMangaChapters(
  mangadexId: string,
  languagePref: LanguagePref = 'en'
): Promise<MangaDexChapterItem[]> {
  const langs = parseLanguagePref(languagePref);
  const pageSize = 500;
  const maxChaptersToScan = 1500;
  const rawChapters: any[] = [];

  for (let offset = 0; offset < maxChaptersToScan; offset += pageSize) {
    const params = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset),
      includeFuturePublishAt: '0',
      'order[chapter]': 'asc',
    });
    for (const lang of langs) {
      params.append('translatedLanguage[]', lang);
    }

    const res = await fetch(`${MANGADEX_API}/manga/${mangadexId}/feed?${params.toString()}`, {
      headers: HEADERS,
    });

    if (!res.ok) {
      throw new Error(`Erreur MangaDex lors du chargement des chapitres (${res.status})`);
    }

    const json = await res.json();
    const data: any[] = json.data || [];
    rawChapters.push(...data);

    const total = typeof json.total === 'number' ? json.total : data.length;
    if (offset + data.length >= total || data.length < pageSize) {
      break;
    }
  }

  // Deduplicate by chapter number (prefer French if both EN/FR exist and user asked for both, otherwise first/newest)
  const byChapterNum = new Map<string, MangaDexChapterItem>();
  for (const ch of rawChapters) {
    const rawNum = ch.attributes?.chapter;
    const label = rawNum && String(rawNum).trim() !== '' ? String(rawNum).trim() : 'Oneshot';
    const numeric = parseChapterNum(label);
    const lang = ch.attributes?.translatedLanguage || langs[0] || 'en';
    const item: MangaDexChapterItem = {
      id: ch.id,
      chapterNumber: label,
      numericChapter: numeric,
      chapterTitle: ch.attributes?.title || null,
      language: lang,
      publishAt: ch.attributes?.readableAt || ch.attributes?.publishAt || new Date().toISOString(),
      chapterUrl: buildChapterUrl(ch),
    };

    const existing = byChapterNum.get(label);
    if (!existing) {
      byChapterNum.set(label, item);
    } else if (existing.language !== 'fr' && lang === 'fr' && langs.includes('fr')) {
      byChapterNum.set(label, item);
    }
  }

  return Array.from(byChapterNum.values()).sort((a, b) => {
    if (a.numericChapter >= 0 && b.numericChapter >= 0 && a.numericChapter !== b.numericChapter) {
      return a.numericChapter - b.numericChapter;
    }
    return new Date(a.publishAt).getTime() - new Date(b.publishAt).getTime();
  });
}

export async function openChapterUrl(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url);
  }
}
