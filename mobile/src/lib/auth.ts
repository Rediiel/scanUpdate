import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppUser } from '../types/manga';
import { supabase } from './supabase';

const STORAGE_KEY = '@mangatracker_active_user_v2';

export async function getStoredUser(): Promise<AppUser | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.id === 'string' && typeof parsed.username === 'string') {
      return parsed as AppUser;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveStoredUser(user: AppUser): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(user));
}

export async function clearStoredUser(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

export async function listExistingUsers(): Promise<AppUser[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .order('username', { ascending: true });
  if (error) throw error;
  return (data || []) as AppUser[];
}

async function claimOrphanRowsForUser(userId: string): Promise<void> {
  if (!supabase) return;

  // Migrate legacy v1 rows (created before multi-user support) to this user
  await Promise.all([
    supabase.from('manga_subscriptions').update({ user_id: userId }).is('user_id', null),
    supabase.from('manga_chapters').update({ user_id: userId }).is('user_id', null),
    supabase.from('push_tokens').update({ user_id: userId }).is('user_id', null),
  ]);
}

export async function loginOrCreateUser(rawUsername: string): Promise<AppUser> {
  if (!supabase) {
    throw new Error('Supabase non configuré.');
  }

  const trimmed = rawUsername.trim();
  if (trimmed.length < 2) {
    throw new Error('Le pseudo doit contenir au moins 2 caractères.');
  }
  const lower = trimmed.toLowerCase();

  // Check if user already exists
  const { data: existing, error: selectErr } = await supabase
    .from('app_users')
    .select('*')
    .eq('username_lower', lower)
    .maybeSingle();

  if (selectErr) throw selectErr;

  if (existing) {
    const user = existing as AppUser;
    await saveStoredUser(user);
    return user;
  }

  // Create new profile
  const { data: created, error: insertErr } = await supabase
    .from('app_users')
    .insert({
      username: trimmed,
      username_lower: lower,
    })
    .select('*')
    .single();

  if (insertErr) throw insertErr;

  const user = created as AppUser;
  await claimOrphanRowsForUser(user.id);
  await saveStoredUser(user);
  return user;
}
