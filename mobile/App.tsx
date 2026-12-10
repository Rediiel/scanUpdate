import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { openChapterUrl } from './src/lib/mangadex';
import { registerForPushNotificationsAsync } from './src/lib/notifications';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';
import { NotificationsTab } from './src/screens/NotificationsTab';
import { SubscriptionsTab } from './src/screens/SubscriptionsTab';
import { MangaChapter, MangaSubscription } from './src/types/manga';

type TabKey = 'notifications' | 'subscriptions';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('notifications');
  const [subscriptions, setSubscriptions] = useState<MangaSubscription[]>([]);
  const [chapters, setChapters] = useState<MangaChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pushNote, setPushNote] = useState<string | null>(null);

  const unreadCount = useMemo(
    () => chapters.filter((c) => !c.is_read).length,
    [chapters]
  );

  const syncData = useCallback(async (isRefresh = false) => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    if (isRefresh) {
      setRefreshing(true);
    }
    setErrorMsg(null);

    try {
      const [subsRes, chaptersRes] = await Promise.all([
        supabase
          .from('manga_subscriptions')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('manga_chapters')
          .select('*')
          .order('publish_at', { ascending: false })
          .limit(100),
      ]);

      if (subsRes.error) throw subsRes.error;
      if (chaptersRes.error) throw chaptersRes.error;

      setSubscriptions((subsRes.data || []) as MangaSubscription[]);
      setChapters((chaptersRes.data || []) as MangaChapter[]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur de synchronisation avec Supabase.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    syncData();

    if (!isSupabaseConfigured) return;

    registerForPushNotificationsAsync().then((res) => {
      if (res.note) {
        setPushNote(res.note);
      }
    });

    let receivedSub: Notifications.EventSubscription | null = null;
    let responseSub: Notifications.EventSubscription | null = null;

    try {
      receivedSub = Notifications.addNotificationReceivedListener(() => {
        syncData(true);
      });

      responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
        setActiveTab('notifications');
        syncData(true);
        const url = response.notification.request.content.data?.chapterUrl;
        if (typeof url === 'string' && url.startsWith('http')) {
          openChapterUrl(url);
        }
      });
    } catch {
      // Ignore notification listener setup errors in Expo Go Android
    }

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncData();
      }
    });

    return () => {
      receivedSub?.remove();
      responseSub?.remove();
      appStateSub.remove();
    };
  }, [syncData]);

  async function handleMarkAsRead(chapter: MangaChapter) {
    if (!supabase) return;

    // Optimistic update
    setChapters((prev) =>
      prev.map((c) => (c.id === chapter.id ? { ...c, is_read: true } : c))
    );

    await supabase
      .from('manga_chapters')
      .update({ is_read: true })
      .eq('id', chapter.id);

    const sub = subscriptions.find((s) => s.mangadex_id === chapter.mangadex_id);
    if (sub) {
      const currentNum = Number.parseFloat(sub.last_read_chapter || '0');
      const chapterNum = Number.parseFloat(chapter.chapter_number);
      if (Number.isFinite(chapterNum) && (!Number.isFinite(currentNum) || chapterNum > currentNum)) {
        await supabase
          .from('manga_subscriptions')
          .update({ last_read_chapter: chapter.chapter_number })
          .eq('id', sub.id);
      }
    }
  }

  async function handleMarkAllAsRead() {
    if (!supabase) return;
    const unreadIds = chapters.filter((c) => !c.is_read).map((c) => c.id);
    if (unreadIds.length === 0) return;

    setChapters((prev) => prev.map((c) => ({ ...c, is_read: true })));

    await supabase
      .from('manga_chapters')
      .update({ is_read: true })
      .in('id', unreadIds);
  }

  if (!isSupabaseConfigured) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.setupContainer}>
          <StatusBar style="light" />
          <Ionicons name="settings-outline" size={48} color="#818CF8" />
          <Text style={styles.setupTitle}>Configuration Supabase requise</Text>
          <Text style={styles.setupText}>
            Copie mobile/.env.example vers mobile/.env et renseigne :{'\n\n'}
            EXPO_PUBLIC_SUPABASE_URL{'\n'}
            EXPO_PUBLIC_SUPABASE_ANON_KEY{'\n\n'}
            Puis relance Expo avec npx expo start -c.
          </Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <StatusBar style="light" />

        <View style={styles.header}>
          <Text style={styles.headerTitle}>MangaTracker</Text>
          <TouchableOpacity onPress={() => syncData(true)} hitSlop={8}>
            <Ionicons name="refresh" size={20} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMsg}</Text>
          </View>
        )}

        {pushNote && (
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerText}>{pushNote}</Text>
          </View>
        )}

        <View style={styles.content}>
          {loading ? (
            <View style={styles.loader}>
              <ActivityIndicator size="large" color="#6366F1" />
            </View>
          ) : activeTab === 'notifications' ? (
            <NotificationsTab
              chapters={chapters}
              subscriptions={subscriptions}
              refreshing={refreshing}
              onRefresh={() => syncData(true)}
              onMarkAsRead={handleMarkAsRead}
              onMarkAllAsRead={handleMarkAllAsRead}
            />
          ) : (
            <SubscriptionsTab
              subscriptions={subscriptions}
              refreshing={refreshing}
              onRefresh={() => syncData(true)}
            />
          )}
        </View>

        <View style={styles.tabBar}>
          <TouchableOpacity
            onPress={() => setActiveTab('notifications')}
            style={styles.tabItem}
          >
            <View>
              <Ionicons
                name={activeTab === 'notifications' ? 'notifications' : 'notifications-outline'}
                size={22}
                color={activeTab === 'notifications' ? '#818CF8' : '#64748B'}
              />
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              )}
            </View>
            <Text
              style={[
                styles.tabLabel,
                activeTab === 'notifications' && styles.tabLabelActive,
              ]}
            >
              À lire
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab('subscriptions')}
            style={styles.tabItem}
          >
            <Ionicons
              name={activeTab === 'subscriptions' ? 'book' : 'book-outline'}
              size={22}
              color={activeTab === 'subscriptions' ? '#818CF8' : '#64748B'}
            />
            <Text
              style={[
                styles.tabLabel,
                activeTab === 'subscriptions' && styles.tabLabelActive,
              ]}
            >
              Mes Mangas
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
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
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  content: {
    flex: 1,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    backgroundColor: '#7F1D1D',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  errorBannerText: {
    color: '#FECACA',
    fontSize: 12,
  },
  infoBanner: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  infoBannerText: {
    color: '#94A3B8',
    fontSize: 11,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#0B1120',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: '#818CF8',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  setupContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 14,
  },
  setupTitle: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  setupText: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
});
