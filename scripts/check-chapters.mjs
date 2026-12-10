/**
 * Daily MangaDex chapter checker + Expo Push notifier.
 * Runs via GitHub Actions (Node 20+ native fetch, zero external dependencies).
 *
 * Required env vars:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 * Optional env vars:
 *   MANGA_LANGUAGES (comma-separated, default: "en")
 */

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const LANGUAGES = (process.env.MANGA_LANGUAGES || 'en')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const MANGADEX_API = 'https://api.mangadex.org';
const EXPO_PUSH_API = 'https://exp.host/--/api/v2/push/send';
const USER_AGENT = 'MangaTrackerPersonalApp/1.0 (https://github.com/user/manga-tracker)';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function supabaseRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function fetchMangaFeed(mangadexId, attempt = 1) {
  const params = new URLSearchParams({
    limit: '10',
    includeFuturePublishAt: '0',
    'order[readableAt]': 'desc',
  });
  for (const lang of LANGUAGES) {
    params.append('translatedLanguage[]', lang);
  }

  const url = `${MANGADEX_API}/manga/${mangadexId}/feed?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (res.status === 429 && attempt <= 3) {
    const retryAfter = Number(res.headers.get('X-RateLimit-Retry-After') || 2);
    const waitMs = Math.max(retryAfter * 1000, 1500 * attempt);
    console.warn(`Rate limited by MangaDex for ${mangadexId}, waiting ${waitMs}ms...`);
    await sleep(waitMs);
    return fetchMangaFeed(mangadexId, attempt + 1);
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`MangaDex feed error for ${mangadexId} (${res.status}): ${body}`);
  }

  const json = await res.json();
  return json.data || [];
}

function buildChapterUrl(chapter) {
  const externalUrl = chapter.attributes?.externalUrl;
  if (externalUrl && typeof externalUrl === 'string' && externalUrl.startsWith('http')) {
    return externalUrl;
  }
  return `https://mangadex.org/chapter/${chapter.id}`;
}

function parseChapterNum(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : -1;
}

function formatChapterLabel(chapter) {
  const num = chapter.attributes?.chapter;
  return num && String(num).trim() !== '' ? String(num).trim() : 'Oneshot';
}

async function sendExpoPushNotifications(tokens, notifications) {
  if (tokens.length === 0 || notifications.length === 0) return;

  // Build concise messages: up to 5 individual manga notifications, or 1 grouped summary
  const payloads = [];
  if (notifications.length <= 5) {
    for (const item of notifications) {
      const chText =
        item.newChapters.length === 1
          ? `Chapitre ${item.newChapters[0].chapter_number} disponible`
          : `${item.newChapters.length} nouveaux chapitres (dernier : ch. ${item.latestChapter})`;

      for (const tokenRow of tokens) {
        payloads.push({
          to: tokenRow.token,
          sound: 'default',
          title: item.title,
          body: chText,
          data: {
            screen: 'notifications',
            mangadexId: item.mangadexId,
            chapterUrl: item.latestChapterUrl,
          },
        });
      }
    }
  } else {
    const titlesPreview = notifications
      .slice(0, 3)
      .map((n) => n.title)
      .join(', ');
    const extraCount = notifications.length - 3;
    const summaryBody = `${titlesPreview} et ${extraCount} autre(s) manga(s) ont de nouveaux chapitres.`;

    for (const tokenRow of tokens) {
      payloads.push({
        to: tokenRow.token,
        sound: 'default',
        title: `${notifications.length} mangas mis à jour`,
        body: summaryBody,
        data: { screen: 'notifications' },
      });
    }
  }

  const staleTokens = new Set();
  for (let i = 0; i < payloads.length; i += 100) {
    const chunk = payloads.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_API, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(chunk),
    });

    if (!res.ok) {
      console.error(`Expo Push API HTTP ${res.status}: ${await res.text()}`);
      continue;
    }

    const result = await res.json();
    const tickets = result.data || [];
    tickets.forEach((ticket, idx) => {
      if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        staleTokens.add(chunk[idx].to);
      }
    });
  }

  for (const staleToken of staleTokens) {
    console.log(`Removing unregistered push token: ${staleToken}`);
    await supabaseRequest(
      `push_tokens?token=eq.${encodeURIComponent(staleToken)}`,
      { method: 'DELETE' }
    );
  }
}

async function main() {
  console.log(`Starting daily manga check (languages: ${LANGUAGES.join(', ')})...`);

  const subscriptions = await supabaseRequest(
    'manga_subscriptions?select=id,mangadex_id,title,last_read_chapter,latest_chapter,latest_chapter_url'
  );

  if (!subscriptions || subscriptions.length === 0) {
    console.log('No subscribed mangas found. Nothing to check.');
    return;
  }

  console.log(`Checking ${subscriptions.length} subscribed manga(s)...`);
  const notificationsToSend = [];

  for (const sub of subscriptions) {
    try {
      const feed = await fetchMangaFeed(sub.mangadex_id);
      await sleep(300); // Stay well under MangaDex 5 req/s global limit

      if (feed.length === 0) {
        console.log(`- ${sub.title}: no chapters found for [${LANGUAGES.join(', ')}]`);
        continue;
      }

      // Deduplicate by chapter number within the fetched page, keeping the newest entry
      const byChapterNum = new Map();
      for (const ch of feed) {
        const chNum = formatChapterLabel(ch);
        if (!byChapterNum.has(chNum)) {
          byChapterNum.set(chNum, ch);
        }
      }

      const uniqueChapters = Array.from(byChapterNum.values());
      // Determine highest chapter by numeric chapter number, fallback to first in feed
      const sortedByNum = [...uniqueChapters].sort((a, b) => {
        const numDiff = parseChapterNum(b.attributes?.chapter) - parseChapterNum(a.attributes?.chapter);
        if (numDiff !== 0) return numDiff;
        return new Date(b.attributes?.readableAt || b.attributes?.publishAt || 0) -
          new Date(a.attributes?.readableAt || a.attributes?.publishAt || 0);
      });

      const newest = sortedByNum[0];
      const newestChapterNum = formatChapterLabel(newest);
      const newestChapterUrl = buildChapterUrl(newest);

      // Update latest known chapter on subscription if changed or missing
      if (
        sub.latest_chapter !== newestChapterNum ||
        sub.latest_chapter_url !== newestChapterUrl
      ) {
        await supabaseRequest(`manga_subscriptions?id=eq.${sub.id}`, {
          method: 'PATCH',
          body: {
            latest_chapter: newestChapterNum,
            latest_chapter_url: newestChapterUrl,
          },
        });
      }

      // Insert only chapters not yet recorded (unique_chapter_per_manga)
      const lastReadNum = parseChapterNum(sub.last_read_chapter);
      const rowsToInsert = uniqueChapters
        .filter((ch) => {
          const chNum = parseChapterNum(ch.attributes?.chapter);
          // If user already read up to chapter X, don't flood unread feed with older chapters
          if (lastReadNum > 0 && chNum >= 0 && chNum <= lastReadNum) {
            return false;
          }
          return true;
        })
        .map((ch) => ({
          mangadex_id: sub.mangadex_id,
          chapter_number: formatChapterLabel(ch),
          chapter_title: ch.attributes?.title || null,
          translated_language: ch.attributes?.translatedLanguage || LANGUAGES[0] || 'en',
          publish_at: ch.attributes?.readableAt || ch.attributes?.publishAt || new Date().toISOString(),
          mangadex_chapter_id: ch.id,
          chapter_url: buildChapterUrl(ch),
          is_read: false,
        }));

      if (rowsToInsert.length === 0) {
        console.log(`- ${sub.title}: up to date (latest: ${newestChapterNum})`);
        continue;
      }

      const inserted = await supabaseRequest(
        'manga_chapters?on_conflict=mangadex_id,chapter_number',
        {
          method: 'POST',
          headers: {
            Prefer: 'resolution=ignore-duplicates,return=representation',
          },
          body: rowsToInsert,
        }
      );

      if (inserted && inserted.length > 0) {
        console.log(`+ ${sub.title}: ${inserted.length} new chapter(s) detected (latest: ${newestChapterNum})`);
        notificationsToSend.push({
          mangadexId: sub.mangadex_id,
          title: sub.title,
          latestChapter: newestChapterNum,
          latestChapterUrl: newestChapterUrl,
          newChapters: inserted,
        });
      } else {
        console.log(`- ${sub.title}: no new chapters (latest: ${newestChapterNum})`);
      }
    } catch (err) {
      console.error(`Error checking ${sub.title} (${sub.mangadex_id}):`, err.message);
    }
  }

  if (notificationsToSend.length > 0) {
    const tokens = await supabaseRequest('push_tokens?select=token');
    console.log(
      `Sending push notifications for ${notificationsToSend.length} manga(s) to ${tokens?.length || 0} device(s)...`
    );
    await sendExpoPushNotifications(tokens || [], notificationsToSend);
  } else {
    console.log('No new chapters detected across all subscriptions.');
  }

  console.log('Daily manga check complete.');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
