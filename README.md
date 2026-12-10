# MangaTracker — Suivi de chapitres de mangas

Application mobile **React Native (Expo)** avec synchronisation quotidienne via **GitHub Actions**, stockage **Supabase** et source publique **MangaDex API**.

## Structure du projet

```text
manga-tracker/
├── .github/workflows/daily-manga-check.yml  # Cron quotidien (08:00 UTC) + lancement manuel
├── scripts/check-chapters.mjs               # Script Node.js de vérification MangaDex + Push Expo
├── supabase/schema.sql                      # Schéma SQL + colonnes de synchro + règles RLS
└── mobile/                                  # Application mobile Expo (2 onglets)
```

---

## 1. Finaliser la base Supabase

1. Ouvre **SQL Editor** dans ton projet Supabase.
2. Copie-colle tout le contenu de `supabase/schema.sql` puis clique sur **Run**.
   *(Le script est idempotent : il met à jour tes tables déjà créées et ajoute les règles RLS nécessaires.)*
3. Récupère tes clés dans **Project Settings → API** :
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key** (pour l'application mobile)
   - **service_role secret key** (uniquement pour GitHub Actions, ne jamais la mettre dans l'app mobile)

---

## 2. Configurer le script quotidien sur GitHub Actions

1. Crée un dépôt GitHub (public ou privé) et pousse ce dossier `manga-tracker`.
2. Va dans **Settings → Secrets and variables → Actions → New repository secret** et ajoute :
   - `SUPABASE_URL` : l'URL de ton projet Supabase
   - `SUPABASE_SERVICE_ROLE_KEY` : ta clé `service_role` Supabase
3. Pour tester tout de suite sans attendre le lendemain : va dans l'onglet **Actions → Daily Manga Chapter Check → Run workflow**.

---

## 3. Lancer l'application mobile avec Expo Go

1. Dans le dossier `mobile`, copie `.env.example` vers `.env` et renseigne tes clés publiques Supabase :
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://ton-projet.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=ta_cle_anon_publique
   ```
2. Installe l'app **Expo Go** sur ton téléphone (Android ou iOS).
3. Lance le serveur local :
   ```bash
   cd mobile
   npx expo start
   ```
4. Scanne le QR code avec Expo Go (ou l'appareil photo sur iOS).

> **Note sur les notifications push** : pour recevoir des notifications push sur un appareil réel avec Expo, utilise un **Development Build** ou configure un `projectId` EAS (`npx eas init` dans `mobile/`). En attendant, l'app synchronise les chapitres à lire à l'ouverture et via le glisser-rafraîchir (pull-to-refresh).
