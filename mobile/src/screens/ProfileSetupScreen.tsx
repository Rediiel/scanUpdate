import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { listExistingUsers, loginOrCreateUser } from '../lib/auth';
import { AppUser } from '../types/manga';

interface ProfileSetupScreenProps {
  onAuthenticated: (user: AppUser) => void;
  onCancel?: () => void;
}

export function ProfileSetupScreen({ onAuthenticated, onCancel }: ProfileSetupScreenProps) {
  const [username, setUsername] = useState('');
  const [existingUsers, setExistingUsers] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    listExistingUsers()
      .then(setExistingUsers)
      .catch(() => {})
      .finally(() => setLoadingUsers(false));
  }, []);

  async function handleSubmit(targetUsername?: string) {
    const value = (targetUsername ?? username).trim();
    if (value.length < 2) {
      Alert.alert('Pseudo invalide', 'Entre au moins 2 caractères pour ton pseudo.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await loginOrCreateUser(value);
      onAuthenticated(user);
    } catch (err: any) {
      Alert.alert('Erreur', err?.message || 'Impossible de charger ce profil.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {onCancel && (
            <TouchableOpacity onPress={onCancel} style={styles.cancelBtn}>
              <Ionicons name="arrow-back" size={20} color="#94A3B8" />
              <Text style={styles.cancelText}>Retour</Text>
            </TouchableOpacity>
          )}

          <View style={styles.hero}>
            <View style={styles.iconCircle}>
              <Ionicons name="book" size={34} color="#818CF8" />
            </View>
            <Text style={styles.title}>MangaTracker</Text>
            <Text style={styles.subtitle}>
              Choisis ton pseudo pour retrouver tes mangas suivis ou créer ton profil en 1 seconde. Aucun mot de passe requis.
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Ton pseudo</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="Ex: Rediel, Alex..."
              placeholderTextColor="#64748B"
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => handleSubmit()}
            />

            <TouchableOpacity
              disabled={submitting}
              onPress={() => handleSubmit()}
              style={styles.submitBtn}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.submitText}>Continuer</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </TouchableOpacity>
          </View>

          {!loadingUsers && existingUsers.length > 0 && (
            <View style={styles.existingSection}>
              <Text style={styles.existingLabel}>Ou sélectionne un profil existant :</Text>
              <View style={styles.chipsWrap}>
                {existingUsers.map((u) => (
                  <TouchableOpacity
                    key={u.id}
                    disabled={submitting}
                    onPress={() => handleSubmit(u.username)}
                    style={styles.userChip}
                  >
                    <Ionicons name="person-circle-outline" size={18} color="#818CF8" />
                    <Text style={styles.userChipText}>{u.username}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 28,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  cancelText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '600',
  },
  hero: {
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#1E1B4B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#4338CA',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
  },
  form: {
    gap: 12,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    color: '#F8FAFC',
    fontSize: 16,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#6366F1',
    borderRadius: 12,
    height: 48,
    marginTop: 4,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  existingSection: {
    gap: 10,
  },
  existingLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  userChipText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
});
