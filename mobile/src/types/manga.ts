export interface MangaSubscription {
  id: string;
  mangadex_id: string;
  title: string;
  last_read_chapter: string;
  cover_url: string | null;
  latest_chapter: string | null;
  latest_chapter_url: string | null;
  created_at: string;
}

export interface MangaChapter {
  id: string;
  mangadex_id: string;
  chapter_number: string;
  chapter_title: string | null;
  translated_language: string;
  publish_at: string;
  mangadex_chapter_id: string | null;
  chapter_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface MangaDexSearchResult {
  mangadexId: string;
  title: string;
  description: string;
  status: string;
  coverUrl: string | null;
}

export interface LatestChapterInfo {
  mangadexChapterId: string;
  chapterNumber: string;
  chapterTitle: string | null;
  chapterUrl: string;
  publishAt: string;
}
