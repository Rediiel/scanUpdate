import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AddMangaModal } from '../components/AddMangaModal';
import { formatLanguageLabel } from '../lib/mangadex';
import { MangaChapter, MangaSubscription } from '../types/manga';

interface SubscriptionsTabProps {
  userId: string;
  subscriptions: MangaSubscription[];
  chapters: MangaChapter[];
  refreshing: boolean;
  onRefresh: () => void;
  onSelectManga: (sub: MangaSubscription) => void;
}

export function SubscriptionsTab({
  userId,
  subscriptions,
  chapters,
  refreshing,
  onRefresh,
  onSelectManga,
}: SubscriptionsTabProps) {
  const [modalVisible, setModalVisible] = useState(false);

  const unreadFromNotifs = useMemo(() => {
    const map = new Map<string, number>();
    for (const ch of chapters) {
      if (!ch.is_read) {
        map.set(ch.mangadex_id, (map.get(ch.mangadex_id) || 0) + 1);
      }
    }
    return map;
  }, [chapters]);

  const sortedSubscriptions = useMemo(() => {
    return [...subscriptions].sort((a, b) => {
      const aPaused = a.is_paused ? 1 : 0;
      const bPaused = b.is_paused ? 1 : 0;
      if (aPaused !== bPaused) return aPaused - bPaused;

      const aUnread = Math.max(a.unread_count || 0, unreadFromNotifs.get(a.mangadex_id) || 0);
      const bUnread = Math.max(b.unread_count || 0, unreadFromNotifs.get(b.mangadex_id) || 0);
      if (aUnread !== bUnread) return bUnread - aUnread;

      return a.title.localeCompare(b.title);
    });
  }, [subscriptions, unreadFromNotifs]);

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
        data={sortedSubscriptions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          sortedSubscriptions.length === 0 ? styles.emptyContainer : styles.listContent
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
              Appuie sur &quot;Ajouter&quot; pour parcourir MangaDex ou voir ce que lisent tes amis.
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
          const unread = Math.max(
            item.unread_count || 0,
            unreadFromNotifs.get(item.mangadex_id) || 0
          );

          return (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => onSelectManga(item)}
              style={[styles.card, item.is_paused && styles.cardPaused]}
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
                  {unread > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>{unread} à lire</Text>
                    </View>
                  )}

                  <View style={styles.langBadge}>
                    <Text style={styles.langBadgeText}>
                      {formatLanguageLabel(item.preferred_languages)}
                    </Text>
                  </View>

                  {item.is_paused && (
                    <View style={styles.pausedBadge}>
                      <Ionicons name="notifications-off" size={11} color="#FCD34D" />
                      <Text style={styles.pausedBadgeText}>Pause</Text>
                    </View>
                  )}
                </View>

                <Text style={styles.metaText}>
                  {item.last_read_chapter !== '0'
                    ? `Lu : Ch. ${item.last_read_chapter}`
                    : 'Non commencé'}
                  {item.latest_chapter ? ` • Dernier : Ch. ${item.latest_chapter}` : ''}
                </Text>
              </View>

              <Ionicons name="chevron-forward" size={20} color="#64748B" />
            </TouchableOpacity>
          );
        }}
      />

      <AddMangaModal
        visible={modalVisible}
        userId={userId}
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
  cardPaused: {
    opacity: 0.72,
  },
  cover: {
    width: 54,
    height: 78,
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
    flexWrap: 'wrap',
    gap: 6,
  },
  unreadBadge: {
    backgroundColor: '#6366F1',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  langBadge: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  langBadgeText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  pausedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#422006',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pausedBadgeText: {
    color: '#FCD34D',
    fontSize: 11,
    fontWeight: '700',
  },
  metaText: {
    color: '#94A3B8',
    fontSize: 12,
  },
});
