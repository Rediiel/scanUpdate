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
import { openChapterUrl } from '../lib/mangadex';
import { MangaChapter, MangaSubscription } from '../types/manga';

interface NotificationsTabProps {
  chapters: MangaChapter[];
  subscriptions: MangaSubscription[];
  refreshing: boolean;
  onRefresh: () => void;
  onMarkAsRead: (chapter: MangaChapter) => Promise<void>;
  onMarkAllAsRead: () => Promise<void>;
  onOpenMangaDetail?: (sub: MangaSubscription) => void;
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) return "À l'instant";
  if (diffHours < 24) return `Il y a ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays}j`;
  return date.toLocaleDateString('fr-FR');
}

export function NotificationsTab({
  chapters,
  subscriptions,
  refreshing,
  onRefresh,
  onMarkAsRead,
  onMarkAllAsRead,
  onOpenMangaDetail,
}: NotificationsTabProps) {
  const [filter, setFilter] = useState<'unread' | 'all'>('unread');

  const subscriptionByMangaId = useMemo(() => {
    const map = new Map<string, MangaSubscription>();
    for (const sub of subscriptions) {
      map.set(sub.mangadex_id, sub);
    }
    return map;
  }, [subscriptions]);

  const unreadCount = useMemo(
    () => chapters.filter((c) => !c.is_read).length,
    [chapters]
  );

  const displayedChapters = useMemo(() => {
    if (filter === 'unread') {
      return chapters.filter((c) => !c.is_read);
    }
    return chapters;
  }, [chapters, filter]);

  async function handleOpenChapter(chapter: MangaChapter) {
    const url =
      chapter.chapter_url ||
      (chapter.mangadex_chapter_id
        ? `https://mangadex.org/chapter/${chapter.mangadex_chapter_id}`
        : null);

    if (url) {
      await openChapterUrl(url);
    }
    if (!chapter.is_read) {
      await onMarkAsRead(chapter);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <View style={styles.filterGroup}>
          <TouchableOpacity
            onPress={() => setFilter('unread')}
            style={[styles.filterPill, filter === 'unread' && styles.filterPillActive]}
          >
            <Text
              style={[
                styles.filterText,
                filter === 'unread' && styles.filterTextActive,
              ]}
            >
              À lire ({unreadCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFilter('all')}
            style={[styles.filterPill, filter === 'all' && styles.filterPillActive]}
          >
            <Text
              style={[
                styles.filterText,
                filter === 'all' && styles.filterTextActive,
              ]}
            >
              Historique ({chapters.length})
            </Text>
          </TouchableOpacity>
        </View>

        {unreadCount > 0 && (
          <TouchableOpacity onPress={onMarkAllAsRead} style={styles.markAllBtn}>
            <Ionicons name="checkmark-done" size={16} color="#818CF8" />
            <Text style={styles.markAllText}>Tout lire</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={displayedChapters}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          displayedChapters.length === 0 ? styles.emptyContainer : styles.listContent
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
            <Ionicons name="notifications-off-outline" size={44} color="#475569" />
            <Text style={styles.emptyTitle}>
              {filter === 'unread'
                ? 'Aucun chapitre en attente'
                : 'Aucune notification reçue'}
            </Text>
            <Text style={styles.emptySubtitle}>
              Le script quotidien vérifie tes mangas sur MangaDex et ajoute ici les nouveaux chapitres.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const manga = subscriptionByMangaId.get(item.mangadex_id);

          return (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleOpenChapter(item)}
              style={[styles.card, !item.is_read && styles.cardUnread]}
            >
              <TouchableOpacity
                disabled={!manga || !onOpenMangaDetail}
                onPress={() => manga && onOpenMangaDetail?.(manga)}
              >
                {manga?.cover_url ? (
                  <Image source={{ uri: manga.cover_url }} style={styles.cover} />
                ) : (
                  <View style={[styles.cover, styles.coverPlaceholder]}>
                    <Ionicons name="book-outline" size={20} color="#64748B" />
                  </View>
                )}
              </TouchableOpacity>

              <View style={styles.cardBody}>
                <View style={styles.titleRow}>
                  {!item.is_read && <View style={styles.unreadDot} />}
                  <Text style={styles.mangaTitle} numberOfLines={1}>
                    {manga?.title || 'Manga suivi'}
                  </Text>
                </View>

                <Text style={styles.chapterNumber}>
                  Chapitre {item.chapter_number}
                  {item.chapter_title ? ` — ${item.chapter_title}` : ''}
                </Text>

                <Text style={styles.metaText}>
                  {formatRelativeDate(item.publish_at)} • {item.translated_language.toUpperCase()}
                </Text>
              </View>

              {!item.is_read ? (
                <TouchableOpacity
                  onPress={() => onMarkAsRead(item)}
                  style={styles.checkBtn}
                  hitSlop={8}
                >
                  <Ionicons name="checkmark-circle-outline" size={24} color="#818CF8" />
                </TouchableOpacity>
              ) : (
                <Ionicons name="open-outline" size={18} color="#64748B" />
              )}
            </TouchableOpacity>
          );
        }}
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
  filterGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1E293B',
  },
  filterPillActive: {
    backgroundColor: '#6366F1',
  },
  filterText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  markAllText: {
    color: '#818CF8',
    fontSize: 13,
    fontWeight: '600',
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
    textAlign: 'center',
  },
  emptySubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  cardUnread: {
    borderLeftWidth: 3,
    borderLeftColor: '#6366F1',
  },
  cover: {
    width: 46,
    height: 66,
    borderRadius: 8,
    backgroundColor: '#334155',
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6366F1',
  },
  mangaTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  chapterNumber: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '500',
  },
  metaText: {
    color: '#64748B',
    fontSize: 12,
  },
  checkBtn: {
    padding: 4,
  },
});
