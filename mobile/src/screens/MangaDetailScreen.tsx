import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  fetchAllMangaChapters,
  formatLanguageLabel,
  openChapterUrl,
  parseChapterNum,
} from '../lib/mangadex';
import { supabase } from '../lib/supabase';
import { LanguagePref, MangaDexChapterItem, MangaSubscription } from '../types/manga';

interface MangaDetailScreenProps {
  subscription: MangaSubscription;
  onBack: () => void;
  onSubscriptionUpdated: () => void;
}

const LANGUAGE_OPTIONS: { value: LanguagePref; label: string }[] = [
  { value: 'en', label: 'EN' },
  { value: 'fr', label: 'FR' },
  { value: 'en,fr', label: 'EN+FR' },
];

export function MangaDetailScreen({
  subscription,
  onBack,
  onSubscriptionUpdated,
}: MangaDetailScreenProps) {
  const [sub, setSub] = useState<MangaSubscription>(subscription);
  const [chaptersAsc, setChaptersAsc] = useState<MangaDexChapterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSub(subscription);
  }, [subscription]);

  const loadChapters = useCallback(async (langPref: LanguagePref) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchAllMangaChapters(sub.mangadex_id, langPref);
      setChaptersAsc(list);

      // Sync latest chapter & exact unread count if list loaded
      if (list.length > 0 && supabase) {
        const latest = list[list.length - 1];
        const lastReadNum = parseChapterNum(sub.last_read_chapter);
        const unread = list.filter((c) => {
          if (lastReadNum <= 0) return true;
          return c.numericChapter > lastReadNum;
        }).length;

        if (
          sub.latest_chapter !== latest.chapterNumber ||
          sub.latest_chapter_url !== latest.chapterUrl ||
          sub.unread_count !== unread
        ) {
          setSub((prev) => ({
            ...prev,
            latest_chapter: latest.chapterNumber,
            latest_chapter_url: latest.chapterUrl,
            unread_count: unread,
          }));
          await supabase
            .from('manga_subscriptions')
            .update({
              latest_chapter: latest.chapterNumber,
              latest_chapter_url: latest.chapterUrl,
              unread_count: unread,
            })
            .eq('id', sub.id);
          onSubscriptionUpdated();
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible de charger la liste des chapitres.');
    } finally {
      setLoading(false);
    }
  }, [sub.id, sub.mangadex_id, sub.last_read_chapter, sub.latest_chapter, sub.latest_chapter_url, sub.unread_count, onSubscriptionUpdated]);

  useEffect(() => {
    loadChapters(sub.preferred_languages || 'en');
  }, [sub.mangadex_id, sub.preferred_languages]);

  const lastReadNum = parseChapterNum(sub.last_read_chapter);

  const nextChapter = useMemo(() => {
    if (chaptersAsc.length === 0) return null;
    if (lastReadNum <= 0) return chaptersAsc[0];
    return chaptersAsc.find((c) => c.numericChapter > lastReadNum) || null;
  }, [chaptersAsc, lastReadNum]);

  const unreadCount = useMemo(() => {
    if (chaptersAsc.length === 0) return sub.unread_count || 0;
    if (lastReadNum <= 0) return chaptersAsc.length;
    return chaptersAsc.filter((c) => c.numericChapter > lastReadNum).length;
  }, [chaptersAsc, lastReadNum, sub.unread_count]);

  const displayedChapters = useMemo(() => {
    return sortOrder === 'desc' ? [...chaptersAsc].reverse() : chaptersAsc;
  }, [chaptersAsc, sortOrder]);

  async function setLastReadChapter(chapterNumber: string) {
    if (!supabase || saving) return;

    setSaving(true);
    const targetNum = parseChapterNum(chapterNumber);
    const newUnread =
      chaptersAsc.length > 0
        ? targetNum <= 0
          ? chaptersAsc.length
          : chaptersAsc.filter((c) => c.numericChapter > targetNum).length
        : 0;

    setSub((prev) => ({
      ...prev,
      last_read_chapter: chapterNumber,
      unread_count: newUnread,
    }));

    try {
      await supabase
        .from('manga_subscriptions')
        .update({
          last_read_chapter: chapterNumber,
          unread_count: newUnread,
        })
        .eq('id', sub.id);

      // Sync unread notification rows in manga_chapters for this manga
      if (sub.user_id) {
        const { data: userRows } = await supabase
          .from('manga_chapters')
          .select('id,chapter_number,is_read')
          .eq('user_id', sub.user_id)
          .eq('mangadex_id', sub.mangadex_id);

        if (userRows && userRows.length > 0) {
          const toMarkRead = userRows
            .filter((r: any) => !r.is_read && parseChapterNum(r.chapter_number) <= targetNum)
            .map((r: any) => r.id);

          if (toMarkRead.length > 0) {
            await supabase
              .from('manga_chapters')
              .update({ is_read: true })
              .in('id', toMarkRead);
          }
        }
      }

      onSubscriptionUpdated();
    } catch (err: any) {
      Alert.alert('Erreur', err?.message || 'Impossible de mettre à jour la progression.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReadChapter(chapter: MangaDexChapterItem, forceAdvance: boolean) {
    await openChapterUrl(chapter.chapterUrl);

    if (forceAdvance || lastReadNum <= 0 || chapter.numericChapter > lastReadNum) {
      await setLastReadChapter(chapter.chapterNumber);
    }
  }

  async function handleTogglePause() {
    if (!supabase) return;
    const nextPaused = !sub.is_paused;
    setSub((prev) => ({ ...prev, is_paused: nextPaused }));
    await supabase
      .from('manga_subscriptions')
      .update({ is_paused: nextPaused })
      .eq('id', sub.id);
    onSubscriptionUpdated();
  }

  async function handleChangeLanguage(nextLang: LanguagePref) {
    if (!supabase || nextLang === sub.preferred_languages) return;
    setSub((prev) => ({ ...prev, preferred_languages: nextLang }));
    await supabase
      .from('manga_subscriptions')
      .update({ preferred_languages: nextLang })
      .eq('id', sub.id);
    onSubscriptionUpdated();
    await loadChapters(nextLang);
  }

  function confirmUnsubscribe() {
    Alert.alert('Se désabonner', `Retirer "${sub.title}" de tes mangas suivis ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: async () => {
          if (!supabase) return;
          await supabase.from('manga_subscriptions').delete().eq('id', sub.id);
          onSubscriptionUpdated();
          onBack();
        },
      },
    ]);
  }

  const latestChapter = chaptersAsc.length > 0 ? chaptersAsc[chaptersAsc.length - 1] : null;

  return (
    <View style={styles.container}>
      {/* Top navigation bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color="#F8FAFC" />
          <Text style={styles.backText}>Mes Mangas</Text>
        </TouchableOpacity>

        <View style={styles.topActions}>
          <TouchableOpacity
            onPress={handleTogglePause}
            style={[styles.iconPill, sub.is_paused && styles.iconPillPaused]}
          >
            <Ionicons
              name={sub.is_paused ? 'notifications-off' : 'notifications'}
              size={16}
              color={sub.is_paused ? '#FCD34D' : '#818CF8'}
            />
            <Text style={[styles.iconPillText, sub.is_paused && styles.iconPillTextPaused]}>
              {sub.is_paused ? 'En pause' : 'Actif'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={confirmUnsubscribe} style={styles.trashBtn} hitSlop={8}>
            <Ionicons name="trash-outline" size={20} color="#94A3B8" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Webtoon Hero Banner */}
      <View style={styles.heroCard}>
        {sub.cover_url ? (
          <Image source={{ uri: sub.cover_url }} style={styles.cover} />
        ) : (
          <View style={[styles.cover, styles.coverPlaceholder]}>
            <Ionicons name="book-outline" size={28} color="#64748B" />
          </View>
        )}

        <View style={styles.heroInfo}>
          <Text style={styles.mangaTitle} numberOfLines={2}>
            {sub.title}
          </Text>

          <Text style={styles.progressText}>
            {sub.last_read_chapter !== '0'
              ? `Lu jusqu'au Ch. ${sub.last_read_chapter}`
              : 'Pas encore commencé'}
            {sub.latest_chapter ? ` / ${sub.latest_chapter}` : ''}
          </Text>

          <View style={styles.badgesRow}>
            <View style={[styles.badge, unreadCount > 0 ? styles.badgeUnread : styles.badgeUpToDate]}>
              <Text style={styles.badgeText}>
                {unreadCount > 0 ? `${unreadCount} à lire` : 'À jour ✓'}
              </Text>
            </View>
          </View>

          {/* Per-manga language selector */}
          <View style={styles.langRow}>
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = (sub.preferred_languages || 'en') === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => handleChangeLanguage(opt.value)}
                  style={[styles.langPill, active && styles.langPillActive]}
                >
                  <Text style={[styles.langText, active && styles.langTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* Sticky Primary CTA: Next Chapter to Read (auto-increments!) */}
      <View style={styles.ctaWrapper}>
        {nextChapter ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handleReadChapter(nextChapter, true)}
            style={styles.ctaBtn}
          >
            <View style={styles.ctaTextCol}>
              <Text style={styles.ctaOverline}>PROCHAIN CHAPITRE À LIRE</Text>
              <Text style={styles.ctaTitle} numberOfLines={1}>
                Continuer : Chapitre {nextChapter.chapterNumber}
                {nextChapter.chapterTitle ? ` — ${nextChapter.chapterTitle}` : ''}
              </Text>
            </View>
            <Ionicons name="play-circle" size={28} color="#FFFFFF" />
          </TouchableOpacity>
        ) : latestChapter ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handleReadChapter(latestChapter, false)}
            style={[styles.ctaBtn, styles.ctaBtnDone]}
          >
            <View style={styles.ctaTextCol}>
              <Text style={styles.ctaOverline}>TU ES À JOUR</Text>
              <Text style={styles.ctaTitle}>
                Relire le dernier : Chapitre {latestChapter.chapterNumber}
              </Text>
            </View>
            <Ionicons name="checkmark-circle" size={26} color="#34D399" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Chapter list toolbar */}
      <View style={styles.listToolbar}>
        <Text style={styles.listTitle}>
          Chapitres ({chaptersAsc.length}) • {formatLanguageLabel(sub.preferred_languages)}
        </Text>

        <View style={styles.listActions}>
          <TouchableOpacity
            onPress={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
            style={styles.smallBtn}
          >
            <Ionicons
              name={sortOrder === 'desc' ? 'arrow-down' : 'arrow-up'}
              size={14}
              color="#CBD5E1"
            />
            <Text style={styles.smallBtnText}>
              {sortOrder === 'desc' ? 'Récents' : 'Début'}
            </Text>
          </TouchableOpacity>

          {latestChapter && unreadCount > 0 && (
            <TouchableOpacity
              onPress={() => setLastReadChapter(latestChapter.chapterNumber)}
              style={styles.smallBtn}
            >
              <Ionicons name="checkmark-done" size={14} color="#818CF8" />
              <Text style={[styles.smallBtnText, { color: '#818CF8' }]}>Tout lu</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Webtoon-style chapter list */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#6366F1" />
          <Text style={styles.loadingText}>Chargement des chapitres MangaDex...</Text>
        </View>
      ) : errorMsg ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity
            onPress={() => loadChapters(sub.preferred_languages || 'en')}
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={displayedChapters}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              Aucun chapitre trouvé en {formatLanguageLabel(sub.preferred_languages)}.
            </Text>
          }
          renderItem={({ item }) => {
            const isRead =
              lastReadNum > 0 && item.numericChapter >= 0 && item.numericChapter <= lastReadNum;
            const isNext = nextChapter?.id === item.id;

            return (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => handleReadChapter(item, false)}
                style={[
                  styles.chapterRow,
                  isRead && styles.chapterRowRead,
                  isNext && styles.chapterRowNext,
                ]}
              >
                <View style={styles.chapterLeft}>
                  <View style={styles.chapterHeaderRow}>
                    <Text
                      style={[
                        styles.chapterNum,
                        isRead && styles.chapterNumRead,
                        isNext && styles.chapterNumNext,
                      ]}
                    >
                      Ch. {item.chapterNumber}
                    </Text>

                    {isNext && (
                      <View style={styles.nextPill}>
                        <Text style={styles.nextPillText}>À LIRE</Text>
                      </View>
                    )}

                    <Text style={styles.langTag}>{item.language.toUpperCase()}</Text>
                  </View>

                  {item.chapterTitle ? (
                    <Text
                      style={[styles.chapterSubtitle, isRead && styles.chapterSubtitleRead]}
                      numberOfLines={1}
                    >
                      {item.chapterTitle}
                    </Text>
                  ) : null}

                  <Text style={styles.chapterDate}>
                    {new Date(item.publishAt).toLocaleDateString('fr-FR')}
                  </Text>
                </View>

                {/* Direct button to mark THIS chapter as last read */}
                <TouchableOpacity
                  onPress={() => setLastReadChapter(item.chapterNumber)}
                  hitSlop={8}
                  style={[styles.markBtn, isRead && styles.markBtnRead]}
                >
                  <Ionicons
                    name={isRead ? 'checkmark-circle' : 'bookmark-outline'}
                    size={16}
                    color={isRead ? '#34D399' : '#94A3B8'}
                  />
                  <Text style={[styles.markBtnText, isRead && styles.markBtnTextRead]}>
                    {isRead ? 'Lu' : 'Dernier lu'}
                  </Text>
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  iconPillPaused: {
    backgroundColor: '#422006',
  },
  iconPillText: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '600',
  },
  iconPillTextPaused: {
    color: '#FCD34D',
  },
  trashBtn: {
    padding: 4,
  },
  heroCard: {
    flexDirection: 'row',
    padding: 16,
    gap: 14,
    backgroundColor: '#111C33',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  cover: {
    width: 78,
    height: 112,
    borderRadius: 10,
    backgroundColor: '#334155',
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInfo: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 4,
  },
  mangaTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
  },
  progressText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '500',
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeUnread: {
    backgroundColor: '#4338CA',
  },
  badgeUpToDate: {
    backgroundColor: '#064E3B',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  langRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  langPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  langPillActive: {
    backgroundColor: '#6366F1',
    borderColor: '#6366F1',
  },
  langText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  langTextActive: {
    color: '#FFFFFF',
  },
  ctaWrapper: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#6366F1',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  ctaBtnDone: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#059669',
  },
  ctaTextCol: {
    flex: 1,
    gap: 2,
  },
  ctaOverline: {
    color: '#E0E7FF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  ctaTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  listToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  listTitle: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  listActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  smallBtnText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  errorText: {
    color: '#FCA5A5',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  emptyText: {
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 28,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 8,
  },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  chapterRowRead: {
    backgroundColor: '#131C2E',
    opacity: 0.72,
  },
  chapterRowNext: {
    borderWidth: 1.5,
    borderColor: '#6366F1',
    backgroundColor: '#1E2647',
  },
  chapterLeft: {
    flex: 1,
    gap: 2,
  },
  chapterHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chapterNum: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  chapterNumRead: {
    color: '#94A3B8',
  },
  chapterNumNext: {
    color: '#C7D2FE',
  },
  nextPill: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  nextPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  langTag: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  chapterSubtitle: {
    color: '#CBD5E1',
    fontSize: 13,
  },
  chapterSubtitleRead: {
    color: '#64748B',
  },
  chapterDate: {
    color: '#64748B',
    fontSize: 11,
  },
  markBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  markBtnRead: {
    borderColor: '#065F46',
    backgroundColor: '#064E3B33',
  },
  markBtnText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  markBtnTextRead: {
    color: '#34D399',
  },
});
