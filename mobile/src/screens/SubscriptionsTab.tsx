import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AddMangaModal } from '../components/AddMangaModal';
import { fetchLatestChapter, openChapterUrl } from '../lib/mangadex';
import { supabase } from '../lib/supabase';
import { MangaSubscription } from '../types/manga';

interface SubscriptionsTabProps {
  subscriptions: MangaSubscription[];
  refreshing: boolean;
  onRefresh: () => void;
}

export function SubscriptionsTab({
  subscriptions,
  refreshing,
  onRefresh,
}: SubscriptionsTabProps) {
  const [modalVisible, setModalVisible] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  async function handleOpenLatestChapter(sub: MangaSubscription) {
    if (openingId) return;

    if (sub.latest_chapter_url) {
      await openChapterUrl(sub.latest_chapter_url);
      return;
    }

    // Fallback: fetch live from MangaDex if not cached yet in Supabase
    setOpeningId(sub.id);
    try {
      const latest = await fetchLatestChapter(sub.mangadex_id, 'en');
      if (!latest) {
        Alert.alert('Aucun chapitre', 'Aucun chapitre anglais trouvé sur MangaDex pour ce titre.');
        return;
      }

      if (supabase) {
        await supabase
          .from('manga_subscriptions')
          .update({
            latest_chapter: latest.chapterNumber,
            latest_chapter_url: latest.chapterUrl,
          })
          .eq('id', sub.id);
        onRefresh();
      }

      await openChapterUrl(latest.chapterUrl);
    } catch (err: any) {
      Alert.alert('Erreur', err?.message || 'Impossible de récupérer le dernier chapitre.');
    } finally {
      setOpeningId(null);
    }
  }

  function confirmUnsubscribe(sub: MangaSubscription) {
    Alert.alert(
      'Se désabonner',
      `Retirer "${sub.title}" de tes mangas suivis ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Retirer',
          style: 'destructive',
          onPress: async () => {
            if (!supabase) return;
            const { error } = await supabase
              .from('manga_subscriptions')
              .delete()
              .eq('id', sub.id);
            if (error) {
              Alert.alert('Erreur', error.message);
            } else {
              onRefresh();
            }
          },
        },
      ]
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <Text style={styles.countText}>
          {subscriptions.length} manga{subscriptions.length > 1 ? 's' : ''} suivi
          {subscriptions.length > 1 ? 's' : ''}
        </Text>

        <TouchableOpacity
          onPress={() => setModalVisible(true)}
          style={styles.addBtn}
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={styles.addBtnText}>Ajouter</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={subscriptions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          subscriptions.length === 0 ? styles.emptyContainer : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#6366F1"
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="library-outline" size={44} color="#475569" />
            <Text style={styles.emptyTitle}>Aucun manga suivi</Text>
            <Text style={styles.emptySubtitle}>
              Appuie sur &quot;Ajouter&quot; pour parcourir MangaDex et t&apos;abonner à tes séries.
            </Text>
            <TouchableOpacity
              onPress={() => setModalVisible(true)}
              style={styles.emptyAddBtn}
            >
              <Text style={styles.addBtnText}>Parcourir les mangas</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const isOpening = openingId === item.id;

          return (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleOpenLatestChapter(item)}
              style={styles.card}
            >
              {item.cover_url ? (
                <Image source={{ uri: item.cover_url }} style={styles.cover} />
              ) : (
                <View style={[styles.cover, styles.coverPlaceholder]}>
                  <Ionicons name="book-outline" size={22} color="#64748B" />
                </View>
              )}

              <View style={styles.cardBody}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>

                <View style={styles.badgeRow}>
                  <View style={styles.chapterBadge}>
                    <Text style={styles.chapterBadgeText}>
                      {item.latest_chapter
                        ? `Dernier : Ch. ${item.latest_chapter}`
                        : 'Ouvrir dernier chapitre'}
                    </Text>
                  </View>
                </View>

                {item.last_read_chapter !== '0' && (
                  <Text style={styles.metaText}>
                    Lu jusqu&apos;au Ch. {item.last_read_chapter}
                  </Text>
                )}
              </View>

              <View style={styles.actions}>
                {isOpening ? (
                  <ActivityIndicator size="small" color="#818CF8" />
                ) : (
                  <Ionicons name="open-outline" size={18} color="#818CF8" />
                )}

                <TouchableOpacity
                  onPress={() => confirmUnsubscribe(item)}
                  hitSlop={8}
                  style={styles.deleteBtn}
                >
                  <Ionicons name="trash-outline" size={18} color="#64748B" />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <AddMangaModal
        visible={modalVisible}
        subscriptions={subscriptions}
        onClose={() => setModalVisible(false)}
        onSubscriptionAdded={onRefresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  countText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '600',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#6366F1',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 4,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 32,
  },
  emptyBox: {
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '600',
  },
  emptySubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyAddBtn: {
    marginTop: 8,
    backgroundColor: '#6366F1',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  cover: {
    width: 52,
    height: 74,
    borderRadius: 8,
    backgroundColor: '#334155',
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 5,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
  },
  chapterBadge: {
    backgroundColor: '#312E81',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  chapterBadgeText: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '600',
  },
  metaText: {
    color: '#64748B',
    fontSize: 12,
  },
  actions: {
    alignItems: 'center',
    gap: 14,
    paddingLeft: 4,
  },
  deleteBtn: {
    padding: 2,
  },
});
