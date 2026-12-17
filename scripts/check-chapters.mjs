/**
 * Daily MangaDex chapter checker + Expo Push notifier (v2 multi-user).
 * Runs via GitHub Actions (Node 20+ native fetch, zero external dependencies).
 *
 * Features:
 * - Deduplicates MangaDex API calls across friends following the same manga + language set
 * - Supports per-manga languages (en, fr, or en,fr)
 * - Respects per-subscription pause mode (is_paused)
 * - Updates latest_chapter, latest_chapter_url, and unread_count on subscriptions
 * - Sends targeted Expo Push notifications only to each user's registered devices
 */

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DEFAULT_LANGUAGES = (process.env.MANGA_LANGUAGES || 'en')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const MANGADEX_API = 'https://api.mangadex.org';
const EXPO_PUSH_API = 'https://exp.host/--/api/v2/push/send';
const USER_AGENT = 'MangaTrackerPersonalApp/2.0 (https://github.com/Rediiel/scanUpdate)';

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

function normalizeLanguages(raw) {
  const list = (raw || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s === 'en' || s === 'fr');
  const unique = Array.from(new Set(list)).sort();
  return unique.length > 0 ? unique : DEFAULT_LANGUAGES;
}

async function fetchMangaFeed(mangadexId, languages, attempt = 1) {
  const params = new URLSearchParams({
    limit: '20',
    includeFuturePublishAt: '0',
    'order[readableAt]': 'desc',
  });
  for (const lang of languages) {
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
    return fetchMangaFeed(mangadexId, languages, attempt + 1);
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

async function sendExpoPushNotificationsForUser(userTokens, notifications) {
  if (userTokens.length === 0 || notifications.length === 0) return [];

  const payloads = [];
  if (notifications.length <= 5) {
    for (const item of notifications) {
      const chText =
        item.newChapters.length === 1
          ? `Chapitre ${item.newChapters[0].chapter_number} disponible`
          : `${item.newChapters.length} nouveaux chapitres (dernier : ch. ${item.latestChapter})`;

      for (const token of userTokens) {
        payloads.push({
          to: token,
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

    for (const token of userTokens) {
      payloads.push({
        to: token,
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

  return Array.from(staleTokens);
}

async function main() {
  console.log('Starting daily manga check (v2 multi-user)...');

  const subscriptions = await supabaseRequest(
    'manga_subscriptions?select=id,user_id,mangadex_id,title,last_read_chapter,latest_chapter,latest_chapter_url,preferred_languages,is_paused,unread_count'
  );

  if (!subscriptions || subscriptions.length === 0) {
    console.log('No subscribed mangas found. Nothing to check.');
    return;
  }

  // Group subscriptions by (mangadex_id + normalized languages) so MangaDex is queried once per unique pair
  const groups = new Map();
  for (const sub of subscriptions) {
    const langs = normalizeLanguages(sub.preferred_languages);
    const key = `${sub.mangadex_id}::${langs.join(',')}`;
    if (!groups.has(key)) {
      groups.set(key, {
        mangadexId: sub.mangadex_id,
        languages: langs,
        subs: [],
      });
    }
    groups.get(key).subs.push(sub);
  }

  console.log(
    `Checking ${groups.size} unique manga/language pair(s) across ${subscriptions.length} subscription(s)...`
  );

  // Map<userId | 'legacy', Array<NotificationItem>>
  const notificationsByUser = new Map();

  for (const group of groups.values()) {
    try {
      const feed = await fetchMangaFeed(group.mangadexId, group.languages);
      await sleep(300);

      if (feed.length === 0) {
        console.log(
          `- ${group.subs[0].title} [${group.languages.join(',')}]: no chapters found`
        );
        continue;
      }

      // Deduplicate by chapter number keeping newest entry
      const byChapterNum = new Map();
      for (const ch of feed) {
        const chNum = formatChapterLabel(ch);
        if (!byChapterNum.has(chNum)) {
          byChapterNum.set(chNum, ch);
        }
      }

      const uniqueChapters = Array.from(byChapterNum.values());
      const sortedByNum = [...uniqueChapters].sort((a, b) => {
        const numDiff =
          parseChapterNum(b.attributes?.chapter) - parseChapterNum(a.attributes?.chapter);
        if (numDiff !== 0) return numDiff;
        return (
          new Date(b.attributes?.readableAt || b.attributes?.publishAt || 0) -
          new Date(a.attributes?.readableAt || a.attributes?.publishAt || 0)
        );
      });

      const newest = sortedByNum[0];
      const newestChapterNum = formatChapterLabel(newest);
      const newestChapterUrl = buildChapterUrl(newest);

      for (const sub of group.subs) {
        const patchBody = {};
        if (
          sub.latest_chapter !== newestChapterNum ||
          sub.latest_chapter_url !== newestChapterUrl
        ) {
          patchBody.latest_chapter = newestChapterNum;
          patchBody.latest_chapter_url = newestChapterUrl;
        }

        // Do not notify if paused or unlinked legacy row
        if (sub.is_paused) {
          if (Object.keys(patchBody).length > 0) {
            await supabaseRequest(`manga_subscriptions?id=eq.${sub.id}`, {
              method: 'PATCH',
              body: patchBody,
            });
          }
          console.log(`- ${sub.title} (user ${sub.user_id || 'legacy'}): paused`);
          continue;
        }

        const lastReadNum = parseChapterNum(sub.last_read_chapter);
        const rowsToInsert = uniqueChapters
          .filter((ch) => {
            const chNum = parseChapterNum(ch.attributes?.chapter);
            if (lastReadNum > 0 && chNum >= 0 && chNum <= lastReadNum) {
              return false;
            }
            return true;
          })
          .map((ch) => ({
            user_id: sub.user_id,
            mangadex_id: sub.mangadex_id,
            chapter_number: formatChapterLabel(ch),
            chapter_title: ch.attributes?.title || null,
            translated_language:
              ch.attributes?.translatedLanguage || group.languages[0] || 'en',
            publish_at:
              ch.attributes?.readableAt ||
              ch.attributes?.publishAt ||
              new Date().toISOString(),
            mangadex_chapter_id: ch.id,
            chapter_url: buildChapterUrl(ch),
            is_read: false,
          }));

        let inserted = [];
        if (rowsToInsert.length > 0 && sub.user_id) {
          inserted =
            (await supabaseRequest(
              'manga_chapters?on_conflict=user_id,mangadex_id,chapter_number',
              {
                method: 'POST',
                headers: {
                  Prefer: 'resolution=ignore-duplicates,return=representation',
                },
                body: rowsToInsert,
              }
            )) || [];
        }

        if (inserted.length > 0) {
          patchBody.unread_count = (sub.unread_count || 0) + inserted.length;
          const userKey = sub.user_id;
          if (!notificationsByUser.has(userKey)) {
            notificationsByUser.set(userKey, []);
          }
          notificationsByUser.get(userKey).push({
            mangadexId: sub.mangadex_id,
            title: sub.title,
            latestChapter: newestChapterNum,
            latestChapterUrl: newestChapterUrl,
            newChapters: inserted,
          });
          console.log(
            `+ ${sub.title} (user ${sub.user_id}): ${inserted.length} new chapter(s)`
          );
        }

        if (Object.keys(patchBody).length > 0) {
          await supabaseRequest(`manga_subscriptions?id=eq.${sub.id}`, {
            method: 'PATCH',
            body: patchBody,
          });
        }
      }
    } catch (err) {
      console.error(`Error checking ${group.mangadexId}:`, err.message);
    }
  }

  if (notificationsByUser.size > 0) {
    const tokens = (await supabaseRequest('push_tokens?select=token,user_id')) || [];
    const staleTokensAll = new Set();

    for (const [userId, items] of notificationsByUser.entries()) {
      const userTokens = tokens
        .filter((t) => t.user_id === userId)
        .map((t) => t.token);

      if (userTokens.length === 0) {
        console.log(`No push token registered for user ${userId}, skipping push.`);
        continue;
      }

      console.log(
        `Sending push for ${items.length} manga(s) to user ${userId} (${userTokens.length} device(s))...`
      );
      const stale = await sendExpoPushNotificationsForUser(userTokens, items);
      stale.forEach((t) => staleTokensAll.add(t));
    }

    for (const staleToken of staleTokensAll) {
      console.log(`Removing unregistered push token: ${staleToken}`);
      await supabaseRequest(
        `push_tokens?token=eq.${encodeURIComponent(staleToken)}`,
        { method: 'DELETE' }
      );
    }
  } else {
    console.log('No new chapters detected across all subscriptions.');
  }

  console.log('Daily manga check complete.');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
