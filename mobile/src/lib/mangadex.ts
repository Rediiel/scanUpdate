import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';
import { LatestChapterInfo, MangaDexSearchResult } from '../types/manga';

const MANGADEX_API = 'https://api.mangadex.org';
const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'MangaTrackerMobileApp/1.0',
};

function pickLocalizedText(map?: Record<string, string>): string {
  if (!map) return '';
  return (
    map.en ||
    map['ja-ro'] ||
    map.fr ||
    Object.values(map)[0] ||
    ''
  );
}

function extractCoverUrl(manga: any): string | null {
  const coverRel = manga.relationships?.find((rel: any) => rel.type === 'cover_art');
  const fileName = coverRel?.attributes?.fileName;
  if (!fileName) return null;
  return `https://uploads.mangadex.org/covers/${manga.id}/${fileName}.256.jpg`;
}

export async function searchMangas(query: string): Promise<MangaDexSearchResult[]> {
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

  // Filter to safe/standard content ratings by default
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.append('availableTranslatedLanguage[]', 'en');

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
  language = 'en'
): Promise<LatestChapterInfo | null> {
  const params = new URLSearchParams({
    limit: '10',
    includeFuturePublishAt: '0',
    'order[readableAt]': 'desc',
  });
  params.append('translatedLanguage[]', language);

  const res = await fetch(`${MANGADEX_API}/manga/${mangadexId}/feed?${params.toString()}`, {
    headers: HEADERS,
  });

  if (!res.ok) {
    throw new Error(`Impossible de récupérer les chapitres (${res.status})`);
  }

  const json = await res.json();
  const chapters: any[] = json.data || [];
  if (chapters.length === 0) return null;

  // Prefer highest chapter number when multiple translations exist near the top
  const sorted = [...chapters].sort((a, b) => {
    const numA = Number.parseFloat(a.attributes?.chapter);
    const numB = Number.parseFloat(b.attributes?.chapter);
    const validA = Number.isFinite(numA);
    const validB = Number.isFinite(numB);
    if (validA && validB && numA !== numB) return numB - numA;
    return (
      new Date(b.attributes?.readableAt || b.attributes?.publishAt || 0).getTime() -
      new Date(a.attributes?.readableAt || a.attributes?.publishAt || 0).getTime()
    );
  });

  const latest = sorted[0];
  const externalUrl = latest.attributes?.externalUrl;
  const chapterUrl =
    externalUrl && typeof externalUrl === 'string' && externalUrl.startsWith('http')
      ? externalUrl
      : `https://mangadex.org/chapter/${latest.id}`;

  const rawNum = latest.attributes?.chapter;
  return {
    mangadexChapterId: latest.id,
    chapterNumber: rawNum && String(rawNum).trim() !== '' ? String(rawNum).trim() : 'Oneshot',
    chapterTitle: latest.attributes?.title || null,
    chapterUrl,
    publishAt: latest.attributes?.readableAt || latest.attributes?.publishAt || new Date().toISOString(),
  };
}

export async function openChapterUrl(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url);
  }
}
