export type LanguagePref = 'en' | 'fr' | 'en,fr';

export interface AppUser {
  id: string;
  username: string;
  username_lower: string;
  created_at: string;
}

export interface MangaSubscription {
  id: string;
  user_id: string | null;
  mangadex_id: string;
  title: string;
  last_read_chapter: string;
  cover_url: string | null;
  latest_chapter: string | null;
  latest_chapter_url: string | null;
  preferred_languages: LanguagePref;
  is_paused: boolean;
  unread_count: number;
  created_at: string;
}

export interface MangaChapter {
  id: string;
  user_id: string | null;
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
  language: string;
}

export interface MangaDexChapterItem {
  id: string;
  chapterNumber: string;
  numericChapter: number;
  chapterTitle: string | null;
  language: string;
  publishAt: string;
  chapterUrl: string;
}

export interface FriendRecommendation {
  mangadexId: string;
  title: string;
  coverUrl: string | null;
  followers: string[];
}
