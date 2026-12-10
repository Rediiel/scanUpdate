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
import { MangaDexSearchResult, MangaSubscription } from '../types/manga';

interface AddMangaModalProps {
  visible: boolean;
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

export function AddMangaModal({
  visible,
  subscriptions,
  onClose,
  onSubscriptionAdded,
}: AddMangaModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MangaDexSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const subscribedIds = new Set(subscriptions.map((s) => s.mangadex_id));

  useEffect(() => {
    if (!visible) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const data = await searchMangas(query);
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
  }, [query, visible]);

  async function handleSubscribe(item: MangaDexSearchResult) {
    if (!supabase || subscribingId) return;

    setSubscribingId(item.mangadexId);
    try {
      const latest = await fetchLatestChapter(item.mangadexId, 'en');

      const { error } = await supabase.from('manga_subscriptions').insert({
        mangadex_id: item.mangadexId,
        title: item.title,
        cover_url: item.coverUrl,
        latest_chapter: latest?.chapterNumber || null,
        latest_chapter_url: latest?.chapterUrl || null,
        // Avoid flooding unread tab with backlog on initial subscribe;
        // future daily checks will notify for every newer chapter.
        last_read_chapter: latest?.chapterNumber || '0',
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
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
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

        <Text style={styles.sectionLabel}>
          {query.trim().length > 0 ? 'Résultats MangaDex' : 'Mangas populaires sur MangaDex'}
        </Text>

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
                    onPress={() => handleSubscribe(item)}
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
    marginTop: 14,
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
  sectionLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginHorizontal: 16,
    marginTop: 14,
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
