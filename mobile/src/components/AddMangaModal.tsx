import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLatestChapter, searchMangas } from '../lib/mangadex';
import { supabase } from '../lib/supabase';
import {
  FriendRecommendation,
  LanguagePref,
  MangaDexSearchResult,
  MangaSubscription,
} from '../types/manga';

interface AddMangaModalProps {
  visible: boolean;
  userId: string;
  subscriptions: MangaSubscription[];
  onClose: () => void;
  onSubscriptionAdded: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  ongoing: 'En cours',
  completed: 'Terminé',
  hiatus: 'En pause',
  cancelled: 'Annulé',
};

const LANGUAGE_OPTIONS: { value: LanguagePref; label: string }[] = [
  { value: 'en', label: 'Anglais (EN)' },
  { value: 'fr', label: 'Français (FR)' },
  { value: 'en,fr', label: 'EN + FR' },
];

export function AddMangaModal({
  visible,
  userId,
  subscriptions,
  onClose,
  onSubscriptionAdded,
}: AddMangaModalProps) {
  const [query, setQuery] = useState('');
  const [selectedLang, setSelectedLang] = useState<LanguagePref>('en');
  const [results, setResults] = useState<MangaDexSearchResult[]>([]);
  const [friendRecs, setFriendRecs] = useState<FriendRecommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const subscribedIds = new Set(subscriptions.map((s) => s.mangadex_id));

  // Load "Suivis par tes amis" when modal opens
  useEffect(() => {
    if (!visible || !supabase) return;

    async function loadFriendRecommendations() {
      if (!supabase) return;
      const [subsRes, usersRes] = await Promise.all([
        supabase
          .from('manga_subscriptions')
          .select('mangadex_id,title,cover_url,user_id')
          .neq('user_id', userId)
          .not('user_id', 'is', null),
        supabase.from('app_users').select('id,username'),
      ]);

      if (subsRes.error || usersRes.error) return;

      const userMap = new Map<string, string>();
      for (const u of usersRes.data || []) {
        userMap.set(u.id, u.username);
      }

      const grouped = new Map<string, FriendRecommendation>();
      for (const row of subsRes.data || []) {
        if (subscribedIds.has(row.mangadex_id)) continue;
        const uname = userMap.get(row.user_id) || 'Ami';
        if (!grouped.has(row.mangadex_id)) {
          grouped.set(row.mangadex_id, {
            mangadexId: row.mangadex_id,
            title: row.title,
            coverUrl: row.cover_url,
            followers: [uname],
          });
        } else {
          const rec = grouped.get(row.mangadex_id)!;
          if (!rec.followers.includes(uname)) {
            rec.followers.push(uname);
          }
        }
      }

      setFriendRecs(Array.from(grouped.values()));
    }

    loadFriendRecommendations();
  }, [visible, userId, subscriptions]);

  useEffect(() => {
    if (!visible) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await searchMangas(query, selectedLang);
        if (!cancelled) {
          setResults(data);
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Erreur lors de la recherche MangaDex.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, query.trim().length === 0 ? 0 : 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, selectedLang, visible]);

  async function handleSubscribe(mangadexId: string, title: string, coverUrl: string | null) {
    if (!supabase || subscribingId) return;

    setSubscribingId(mangadexId);
    try {
      const latest = await fetchLatestChapter(mangadexId, selectedLang);

      const { error } = await supabase.from('manga_subscriptions').insert({
        user_id: userId,
        mangadex_id: mangadexId,
        title,
        cover_url: coverUrl,
        latest_chapter: latest?.chapterNumber || null,
        latest_chapter_url: latest?.chapterUrl || null,
        last_read_chapter: latest?.chapterNumber || '0',
        preferred_languages: selectedLang,
        is_paused: false,
        unread_count: 0,
      });

      if (error) {
        throw error;
      }

      onSubscriptionAdded();
    } catch (err: any) {
      Alert.alert('Erreur', err?.message || "Impossible de s'abonner à ce manga.");
    } finally {
      setSubscribingId(null);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Ajouter un manga</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={8}>
            <Ionicons name="close" size={24} color="#E5E7EB" />
          </TouchableOpacity>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#9CA3AF" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher un manga (ex: One Piece, Dandadan)..."
            placeholderTextColor="#6B7280"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color="#6B7280" />
            </TouchableOpacity>
          )}
        </View>

        {/* Language selector */}
        <View style={styles.langRow}>
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = selectedLang === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setSelectedLang(opt.value)}
                style={[styles.langPill, active && styles.langPillActive]}
              >
                <Text style={[styles.langText, active && styles.langTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#6366F1" />
          </View>
        ) : errorMsg ? (
          <View style={styles.center}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.mangadexId}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <>
                {query.trim().length === 0 && friendRecs.length > 0 && (
                  <View style={styles.friendsSection}>
                    <Text style={styles.sectionLabel}>Suivis par tes amis</Text>
                    <View style={styles.friendsList}>
                      {friendRecs.map((rec) => {
                        const isSubscribed = subscribedIds.has(rec.mangadexId);
                        const isBusy = subscribingId === rec.mangadexId;
                        return (
                          <View key={rec.mangadexId} style={styles.card}>
                            {rec.coverUrl ? (
                              <Image source={{ uri: rec.coverUrl }} style={styles.cover} />
                            ) : (
                              <View style={[styles.cover, styles.coverPlaceholder]}>
                                <Ionicons name="book-outline" size={22} color="#6B7280" />
                              </View>
                            )}

                            <View style={styles.cardBody}>
                              <Text style={styles.title} numberOfLines={2}>
                                {rec.title}
                              </Text>
                              <Text style={styles.friendFollowers} numberOfLines={1}>
                                Suivi par {rec.followers.join(', ')}
                              </Text>
                            </View>

                            <TouchableOpacity
                              disabled={isSubscribed || isBusy}
                              onPress={() =>
                                handleSubscribe(rec.mangadexId, rec.title, rec.coverUrl)
                              }
                              style={[
                                styles.subscribeBtn,
                                isSubscribed && styles.subscribedBtn,
                              ]}
                            >
                              {isBusy ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : isSubscribed ? (
                                <Text style={styles.subscribedBtnText}>Abonné ✓</Text>
                              ) : (
                                <Text style={styles.subscribeBtnText}>S&apos;abonner</Text>
                              )}
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                <Text style={styles.sectionLabel}>
                  {query.trim().length > 0
                    ? 'Résultats MangaDex'
                    : 'Mangas populaires sur MangaDex'}
                </Text>
              </>
            }
            ListEmptyComponent={
              <Text style={styles.emptyText}>Aucun manga trouvé pour cette recherche.</Text>
            }
            renderItem={({ item }) => {
              const isSubscribed = subscribedIds.has(item.mangadexId);
              const isBusy = subscribingId === item.mangadexId;

              return (
                <View style={styles.card}>
                  {item.coverUrl ? (
                    <Image source={{ uri: item.coverUrl }} style={styles.cover} />
                  ) : (
                    <View style={[styles.cover, styles.coverPlaceholder]}>
                      <Ionicons name="book-outline" size={22} color="#6B7280" />
                    </View>
                  )}

                  <View style={styles.cardBody}>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.status}>
                      {STATUS_LABELS[item.status] || item.status}
                    </Text>
                  </View>

                  <TouchableOpacity
                    disabled={isSubscribed || isBusy}
                    onPress={() =>
                      handleSubscribe(item.mangadexId, item.title, item.coverUrl)
                    }
                    style={[
                      styles.subscribeBtn,
                      isSubscribed && styles.subscribedBtn,
                    ]}
                  >
                    {isBusy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : isSubscribed ? (
                      <Text style={styles.subscribedBtnText}>Abonné ✓</Text>
                    ) : (
                      <Text style={styles.subscribeBtnText}>S&apos;abonner</Text>
                    )}
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  closeBtn: {
    padding: 4,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 15,
  },
  langRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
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
    fontSize: 12,
    fontWeight: '600',
  },
  langTextActive: {
    color: '#FFFFFF',
  },
  friendsSection: {
    marginBottom: 8,
  },
  friendsList: {
    gap: 10,
  },
  sectionLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 12,
    marginBottom: 8,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorText: {
    color: '#FCA5A5',
    textAlign: 'center',
  },
  emptyText: {
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 32,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 10,
    gap: 12,
  },
  cover: {
    width: 48,
    height: 68,
    borderRadius: 8,
    backgroundColor: '#334155',
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 4,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  status: {
    color: '#94A3B8',
    fontSize: 12,
  },
  friendFollowers: {
    color: '#A5B4FC',
    fontSize: 12,
    fontWeight: '500',
  },
  subscribeBtn: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    minWidth: 90,
    alignItems: 'center',
  },
  subscribeBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  subscribedBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  subscribedBtnText: {
    color: '#94A3B8',
    fontWeight: '600',
    fontSize: 13,
  },
});
