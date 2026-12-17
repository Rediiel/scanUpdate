import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
} catch {
  // Ignore handler setup errors in unsupported environments
}

export interface PushRegistrationResult {
  token: string | null;
  note?: string;
}

export async function registerForPushNotificationsAsync(
  userId?: string | null
): Promise<PushRegistrationResult> {
  try {
    if (Platform.OS === 'web') {
      return { token: null };
    }

    if (Constants.appOwnership === 'expo' && Platform.OS === 'android') {
      return {
        token: null,
        note: 'Mode Expo Go Android : la synchro fonctionne ; les push nécessitent ton APK.',
      };
    }

    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync('manga-chapters', {
          name: 'Nouveaux chapitres',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      } catch {
        // Non-blocking
      }
    }

    if (!Device.isDevice) {
      return {
        token: null,
        note: 'Simulateur détecté : les notifications push nécessitent un appareil physique.',
      };
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return {
        token: null,
        note: 'Permission de notification refusée.',
      };
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

    const tokenData = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const token = tokenData.data;

    if (supabase && token) {
      // Update user_id on existing device token when switching accounts on the same phone
      await supabase
        .from('push_tokens')
        .upsert(
          { token, user_id: userId || null },
          { onConflict: 'token', ignoreDuplicates: false }
        );
    }

    return { token };
  } catch (err: any) {
    return {
      token: null,
      note: err?.message || 'Token push indisponible.',
    };
  }
}
