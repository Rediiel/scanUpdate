-- =============================================================================
-- MangaTracker v2 - Schéma multi-utilisateurs (pseudo sans mot de passe)
-- Script idempotent : conserve les abonnements/tokens existants et migre
-- les contraintes pour supporter plusieurs comptes, les langues par manga,
-- la mise en pause des notifications et le compteur de chapitres à lire.
-- =============================================================================

-- 0. Table des profils utilisateurs (pseudo unique sans mot de passe)
CREATE TABLE IF NOT EXISTS public.app_users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 1. Table des mangas suivis (par utilisateur)
CREATE TABLE IF NOT EXISTS public.manga_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  mangadex_id UUID NOT NULL,
  title TEXT NOT NULL,
  last_read_chapter TEXT DEFAULT '0',
  cover_url TEXT,
  latest_chapter TEXT,
  latest_chapter_url TEXT,
  preferred_languages TEXT DEFAULT 'en' NOT NULL,
  is_paused BOOLEAN DEFAULT FALSE NOT NULL,
  unread_count INTEGER DEFAULT 0 NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.manga_subscriptions
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS latest_chapter TEXT,
  ADD COLUMN IF NOT EXISTS latest_chapter_url TEXT,
  ADD COLUMN IF NOT EXISTS preferred_languages TEXT DEFAULT 'en' NOT NULL,
  ADD COLUMN IF NOT EXISTS is_paused BOOLEAN DEFAULT FALSE NOT NULL,
  ADD COLUMN IF NOT EXISTS unread_count INTEGER DEFAULT 0 NOT NULL;

-- Migration de la contrainte unique : d'un manga global -> un manga par utilisateur
ALTER TABLE public.manga_subscriptions
  DROP CONSTRAINT IF EXISTS manga_subscriptions_mangadex_id_key;

DROP INDEX IF EXISTS idx_manga_subscriptions_user_manga;
ALTER TABLE public.manga_subscriptions
  DROP CONSTRAINT IF EXISTS unique_subscription_per_user;
ALTER TABLE public.manga_subscriptions
  ADD CONSTRAINT unique_subscription_per_user UNIQUE (user_id, mangadex_id);

-- 2. Table des chapitres détectés (notifications / onglet "À lire", par utilisateur)
CREATE TABLE IF NOT EXISTS public.manga_chapters (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  mangadex_id UUID NOT NULL,
  chapter_number TEXT NOT NULL,
  chapter_title TEXT,
  translated_language TEXT DEFAULT 'en',
  publish_at TIMESTAMP WITH TIME ZONE NOT NULL,
  mangadex_chapter_id UUID,
  chapter_url TEXT,
  is_read BOOLEAN DEFAULT FALSE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.manga_chapters
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS mangadex_chapter_id UUID,
  ADD COLUMN IF NOT EXISTS chapter_url TEXT,
  ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE NOT NULL;

ALTER TABLE public.manga_chapters
  DROP CONSTRAINT IF EXISTS unique_chapter_per_manga;

DROP INDEX IF EXISTS idx_manga_chapters_user_manga_chapter;
ALTER TABLE public.manga_chapters
  DROP CONSTRAINT IF EXISTS unique_chapter_per_user;
ALTER TABLE public.manga_chapters
  ADD CONSTRAINT unique_chapter_per_user UNIQUE (user_id, mangadex_id, chapter_number);

CREATE INDEX IF NOT EXISTS idx_manga_chapters_unread_publish
  ON public.manga_chapters (user_id, is_read, publish_at DESC);

-- 3. Table des tokens Expo Push (liée à l'utilisateur actif sur l'appareil)
CREATE TABLE IF NOT EXISTS public.push_tokens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE;

-- 4. Droits d'accès API (GRANT) + RLS pour usage cercle d'amis (clé anon / publishable)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_users TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.manga_subscriptions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.manga_chapters TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_tokens TO anon, authenticated;

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manga_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manga_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon all on app_users" ON public.app_users;
CREATE POLICY "Allow anon all on app_users"
  ON public.app_users
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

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
