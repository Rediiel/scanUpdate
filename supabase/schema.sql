-- =============================================================================
-- MangaTracker - Schéma complet & mise à jour incrémentale (Supabase / PostgreSQL)
-- Ce script est idempotent : tu peux l'exécuter tel quel même si tu as déjà
-- créé les 3 tables de base.
-- =============================================================================

-- 1. Table des mangas suivis
CREATE TABLE IF NOT EXISTS public.manga_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  mangadex_id UUID NOT NULL UNIQUE,
  title TEXT NOT NULL,
  last_read_chapter TEXT DEFAULT '0',
  cover_url TEXT,
  latest_chapter TEXT,
  latest_chapter_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Colonnes ajoutées si la table existait déjà sans elles
ALTER TABLE public.manga_subscriptions
  ADD COLUMN IF NOT EXISTS latest_chapter TEXT,
  ADD COLUMN IF NOT EXISTS latest_chapter_url TEXT;

-- 2. Table des chapitres détectés (notifications / onglet "À lire")
CREATE TABLE IF NOT EXISTS public.manga_chapters (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  mangadex_id UUID NOT NULL,
  chapter_number TEXT NOT NULL,
  chapter_title TEXT,
  translated_language TEXT DEFAULT 'en',
  publish_at TIMESTAMP WITH TIME ZONE NOT NULL,
  mangadex_chapter_id UUID,
  chapter_url TEXT,
  is_read BOOLEAN DEFAULT FALSE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT unique_chapter_per_manga UNIQUE (mangadex_id, chapter_number)
);

-- Colonnes ajoutées si la table existait déjà sans elles
ALTER TABLE public.manga_chapters
  ADD COLUMN IF NOT EXISTS mangadex_chapter_id UUID,
  ADD COLUMN IF NOT EXISTS chapter_url TEXT,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE NOT NULL;

CREATE INDEX IF NOT EXISTS idx_manga_chapters_unread_publish
  ON public.manga_chapters (is_read, publish_at DESC);

-- 3. Table des tokens Expo Push
CREATE TABLE IF NOT EXISTS public.push_tokens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Droits d'accès API (GRANT) + RLS pour usage personnel (clé anon / publishable)
-- Note : Supabase ne donne plus automatiquement les droits sur les nouvelles tables
-- au rôle anon ; il faut donc les accorder explicitement en plus des règles RLS.
-- Pour une app publique multi-utilisateurs, ajoute Supabase Auth + colonne user_id.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.manga_subscriptions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.manga_chapters TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_tokens TO anon, authenticated;

ALTER TABLE public.manga_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manga_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon all on manga_subscriptions" ON public.manga_subscriptions;
CREATE POLICY "Allow anon all on manga_subscriptions"
  ON public.manga_subscriptions
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on manga_chapters" ON public.manga_chapters;
CREATE POLICY "Allow anon all on manga_chapters"
  ON public.manga_chapters
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on push_tokens" ON public.push_tokens;
CREATE POLICY "Allow anon all on push_tokens"
  ON public.push_tokens
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);
