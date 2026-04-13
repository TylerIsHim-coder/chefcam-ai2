import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  InteractionManager,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FridgeProcessingOverlay } from '../components/FridgeProcessingOverlay';
import { useApp } from '../context/AppContext';
import { compressFridgePhotoTo1024Square } from '../lib/fridgePhoto1024';
import { analyzeFridgeImages, MAX_FRIDGE_PHOTOS_FOR_VISION } from '../services/aiScan';
import { analyzeMealImage } from '../services/mealScan';
import { yieldToMain } from '../utils/yieldToMain';
import type { MainStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';
import type { FridgeIngredient } from '../types/fridgeIngredient';
import {
  mergeFridgeIngredients,
  parseIngredientNamesLocal,
  titleCaseWords,
} from '../utils/fridgeIngredients';

type ScanMode = 'fridge' | 'meal';
type FridgeFlowPhase = 'camera' | 'photoReview' | 'processing' | 'ingredientsReview';

async function deleteIfPresent(uri: string | undefined): Promise<void> {
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    /* ignore */
  }
}

export function ScanScreen() {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const camRef = useRef<InstanceType<typeof CameraView>>(null);

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanMode, setScanMode] = useState<ScanMode>('fridge');
  const [statusMessage, setStatusMessage] = useState('');
  const [processDetail, setProcessDetail] = useState('');
  const [fridgeQueuedUris, setFridgeQueuedUris] = useState<string[]>([]);
  const fridgeQueueRef = useRef<string[]>([]);
  const [extraIngredientText, setExtraIngredientText] = useState('');
  const [fridgePhase, setFridgePhase] = useState<FridgeFlowPhase>('camera');
  const [showAddMissedRow, setShowAddMissedRow] = useState(false);
  /** Vision-detected + user-added items before “Find recipes” (pantry merged only at recipe time). */
  const [ingredientsReviewList, setIngredientsReviewList] = useState<FridgeIngredient[]>([]);

  const { addNutrition } = useApp();

  useEffect(() => {
    fridgeQueueRef.current = fridgeQueuedUris;
  }, [fridgeQueuedUris]);

  useEffect(() => {
    return () => {
      for (const u of fridgeQueueRef.current) {
        void deleteIfPresent(u);
      }
    };
  }, []);

  const clearFridgeQueue = useCallback(() => {
    setFridgePhase('camera');
    setIngredientsReviewList([]);
    setExtraIngredientText('');
    setShowAddMissedRow(false);
    setFridgeQueuedUris((prev) => {
      for (const u of prev) void deleteIfPresent(u);
      fridgeQueueRef.current = [];
      return [];
    });
  }, []);

  const removeFridgeQueuedUri = useCallback((uri: string) => {
    const prev = fridgeQueueRef.current;
    const next = prev.filter((u) => u !== uri);
    void deleteIfPresent(uri);
    fridgeQueueRef.current = next;
    setFridgeQueuedUris(next);
    if (next.length === 0) setFridgePhase('camera');
  }, []);

  const runFridgeQueueAnalysis = useCallback(async () => {
    const snapshot = [...fridgeQueueRef.current];
    if (snapshot.length === 0) return;
    setFridgePhase('processing');
    setProcessDetail('Reading your fridge photos…');
    await new Promise<void>((resolve) => {
      InteractionManager.runAfterInteractions(() => resolve());
    });
    await yieldToMain();
    try {
      const ingredients = await analyzeFridgeImages(snapshot);
      fridgeQueueRef.current = [];
      setFridgeQueuedUris([]);
      for (const u of snapshot) await deleteIfPresent(u);
      setIngredientsReviewList(ingredients);
      setFridgePhase('ingredientsReview');
    } catch (e) {
      Alert.alert(
        'Fridge scan failed',
        e instanceof Error ? e.message : 'Could not analyze these photos. Try again.',
        [{ text: 'OK' }]
      );
      setFridgePhase('photoReview');
    } finally {
      setProcessDetail('');
    }
  }, []);

  const runMealAnalysis = useCallback(
    async (uri: string) => {
      setBusy(true);
      try {
        setStatusMessage('Analyzing your plate…');
        const est = await analyzeMealImage(uri);
        setStatusMessage('');
        Alert.alert(
          'Log this meal?',
          `Detected ${est.calories} kcal\n${est.protein.toFixed(1)}g protein · ${est.carbs.toFixed(1)}g carbs · ${est.fat.toFixed(1)}g fat\n\nAdd these amounts to today’s rings?`,
          [
            {
              text: "Don't log",
              style: 'cancel',
              onPress: () => navigation.goBack(),
            },
            {
              text: 'Add to today',
              onPress: () => {
                addNutrition({
                  calories: est.calories,
                  protein: est.protein,
                  carbs: est.carbs,
                  fat: est.fat,
                });
                navigation.goBack();
              },
            },
          ],
          { cancelable: true, onDismiss: () => navigation.goBack() }
        );
      } catch (e) {
        Alert.alert(
          'Meal scan failed',
          e instanceof Error ? e.message : 'Try another photo.',
          [{ text: 'OK' }]
        );
      } finally {
        setStatusMessage('');
        setBusy(false);
      }
    },
    [addNutrition, navigation]
  );

  const onFridgeCapture = useCallback(async () => {
    if (!camRef.current || busy) return;
    if (fridgeQueueRef.current.length >= MAX_FRIDGE_PHOTOS_FOR_VISION) {
      Alert.alert(
        'Maximum angles',
        `You can save up to ${MAX_FRIDGE_PHOTOS_FOR_VISION} photos. Remove one on the review screen or tap Done to process.`
      );
      return;
    }
    setBusy(true);
    setStatusMessage('Capturing…');
    try {
      const photo = await camRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (!photo?.uri) {
        Alert.alert('Photo failed', 'No image was saved. Try again.');
        setBusy(false);
        setStatusMessage('');
        return;
      }
      setStatusMessage('Optimizing…');
      const compressedUri = await compressFridgePhotoTo1024Square(photo.uri);
      await deleteIfPresent(photo.uri);

      setFridgeQueuedUris((prev) => {
        if (prev.length >= MAX_FRIDGE_PHOTOS_FOR_VISION) {
          void deleteIfPresent(compressedUri);
          return prev;
        }
        const next = [...prev, compressedUri];
        fridgeQueueRef.current = next;
        return next;
      });
      setFridgePhase('photoReview');
    } catch (e) {
      Alert.alert(
        'Photo failed',
        e instanceof Error ? e.message : 'Try again with a steady shot.',
        [{ text: 'OK' }]
      );
    } finally {
      setBusy(false);
      setStatusMessage('');
    }
  }, [busy]);

  const onMealCapture = useCallback(async () => {
    if (!camRef.current || busy) return;
    try {
      const photo = await camRef.current.takePictureAsync({
        quality: 0.92,
        skipProcessing: false,
      });
      if (photo?.uri) await runMealAnalysis(photo.uri);
    } catch (e) {
      setBusy(false);
      Alert.alert(
        'Photo failed',
        e instanceof Error ? e.message : 'Try again with a steady shot.'
      );
    }
  }, [busy, runMealAnalysis]);

  const onGallery = useCallback(async () => {
    if (busy) return;
    const { status } =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return;

    if (scanMode === 'fridge') {
      const room = MAX_FRIDGE_PHOTOS_FOR_VISION - fridgeQueuedUris.length;
      if (room <= 0) {
        Alert.alert(
          'Maximum angles',
          `You already have ${MAX_FRIDGE_PHOTOS_FOR_VISION} photos. Remove one on the review screen or tap Done to process.`
        );
        return;
      }
      setBusy(true);
      setStatusMessage('Opening photos…');
      try {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 1,
          allowsMultipleSelection: true,
          selectionLimit: room,
        });
        if (res.canceled || !res.assets?.length) return;

        const compressedBatch: string[] = [];
        for (let i = 0; i < res.assets.length; i++) {
          const uri = res.assets[i]?.uri;
          if (!uri) continue;
          setStatusMessage(`Optimizing ${i + 1} of ${res.assets.length}…`);
          compressedBatch.push(await compressFridgePhotoTo1024Square(uri));
        }

        setFridgeQueuedUris((prev) => {
          const space = MAX_FRIDGE_PHOTOS_FOR_VISION - prev.length;
          const useUris = compressedBatch.slice(0, space);
          const overflow = compressedBatch.slice(space);
          for (const u of overflow) void deleteIfPresent(u);
          const next = [...prev, ...useUris];
          fridgeQueueRef.current = next;
          return next;
        });
        setFridgePhase('photoReview');
      } catch (e) {
        Alert.alert(
          'Photos failed',
          e instanceof Error ? e.message : 'Could not add those photos.',
          [{ text: 'OK' }]
        );
      } finally {
        setBusy(false);
        setStatusMessage('');
      }
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      await runMealAnalysis(res.assets[0].uri);
    }
  }, [busy, fridgeQueuedUris.length, runMealAnalysis, scanMode]);

  const addTypedMissedIngredients = useCallback(() => {
    const raw = extraIngredientText.trim();
    if (!raw) {
      Alert.alert('Add ingredients', 'Type one or more items (e.g. cilantro, Greek yogurt).');
      return;
    }
    Keyboard.dismiss();
    const added = parseIngredientNamesLocal(raw);
    if (added.length === 0) {
      Alert.alert(
        'No ingredients parsed',
        'Try clearer food names separated by commas.'
      );
      return;
    }
    setIngredientsReviewList((prev) => mergeFridgeIngredients(prev, added));
    setExtraIngredientText('');
    setShowAddMissedRow(false);
  }, [extraIngredientText]);

  const handleFindRecipes = useCallback(() => {
    if (ingredientsReviewList.length === 0) {
      Alert.alert('No ingredients', 'Add at least one ingredient before finding recipes.');
      return;
    }
    navigation.navigate('RecipeFinding', { ingredients: ingredientsReviewList });
  }, [ingredientsReviewList, navigation]);

  const clearIngredientReviewAndExit = useCallback(() => {
    setExtraIngredientText('');
    setShowAddMissedRow(false);
    setIngredientsReviewList([]);
    setFridgePhase('camera');
    navigation.goBack();
  }, [navigation]);

  if (!permission) {
    return <View style={styles.fill} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.fill, styles.permissionBox]}>
        <Text style={styles.permissionText}>
          Camera access is needed to photograph your fridge or meals.
        </Text>
        <Pressable style={styles.permissionBtn} onPress={requestPermission}>
          <Text style={styles.permissionBtnText}>Allow camera</Text>
        </Pressable>
        <Pressable onPress={() => navigation.goBack()}>
          <Text style={styles.goBack}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const isMeal = scanMode === 'meal';
  const fridgeFlowBlocking =
    !isMeal &&
    (fridgePhase === 'photoReview' ||
      fridgePhase === 'processing' ||
      fridgePhase === 'ingredientsReview');
  const showCameraChrome =
    isMeal || (!fridgeFlowBlocking && fridgePhase === 'camera');

  return (
    <View style={styles.fill}>
      <CameraView
        key="scanner-picture"
        ref={camRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        mode="picture"
      />

      {showCameraChrome ? (
        <View
          style={[styles.topBar, { paddingTop: insets.top + 12 }]}
          pointerEvents="box-none"
        >
          <Pressable style={styles.circleBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="close" size={26} color="#FFF" />
          </Pressable>

          <View style={styles.segment}>
            <Pressable
              onPress={() => {
                setScanMode('fridge');
              }}
              style={[styles.segBtn, !isMeal && styles.segBtnActive]}
            >
              <Text style={[styles.segText, !isMeal && styles.segTextActive]}>
                Fridge
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                clearFridgeQueue();
                setScanMode('meal');
              }}
              style={[styles.segBtn, isMeal && styles.segBtnActive]}
            >
              <Text style={[styles.segText, isMeal && styles.segTextActive]}>
                Meal
              </Text>
            </Pressable>
          </View>

          <Pressable style={styles.circleBtn} onPress={() => setTorch((t) => !t)}>
            <Ionicons name="flashlight" size={22} color="#FFF" />
          </Pressable>
        </View>
      ) : null}

      {showCameraChrome ? (
        <View style={styles.reticleWrap} pointerEvents="none">
          <View style={styles.reticle}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
            <View style={styles.scanLabel}>
              <Text style={styles.scanLabelText}>
                {isMeal ? 'MEAL / PLATE' : 'FRIDGE'}
              </Text>
            </View>
          </View>
          <Text style={styles.hint}>
            {isMeal
              ? 'Center the whole plate — top-down works best'
              : 'Capture your fridge — tap the shutter for each angle'}
          </Text>
          <Text style={styles.subHint}>
            {isMeal
              ? 'Even light · sharp focus · include drinks or sides if part of the meal'
              : `Up to ${MAX_FRIDGE_PHOTOS_FOR_VISION} angles · PHOTOS can pick several at once`}
          </Text>
        </View>
      ) : null}

      {showCameraChrome ? (
        <View
          style={[styles.bottomBar, { paddingBottom: insets.bottom + 20 }]}
          pointerEvents="box-none"
        >
          <Pressable
            style={styles.sideControl}
            onPress={onGallery}
            disabled={busy}
          >
            <View style={[styles.circleBtn, busy && styles.dimmed]}>
              <Ionicons name="images-outline" size={22} color="#FFF" />
            </View>
            <Text style={styles.sideLabel}>
              {isMeal ? 'GALLERY' : 'PHOTOS'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.shutterOuter}
            onPress={isMeal ? onMealCapture : onFridgeCapture}
            disabled={busy}
          >
            <View style={styles.shutterInner} />
          </Pressable>

          <Pressable
            style={styles.sideControl}
            onPress={() => navigation.navigate('ManualInput')}
            disabled={busy}
          >
            <View style={[styles.circleBtn, busy && styles.dimmed]}>
              <Ionicons name="keypad-outline" size={22} color="#FFF" />
            </View>
            <Text style={styles.sideLabel}>MANUAL</Text>
          </Pressable>
        </View>
      ) : null}

      {busy ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#FFF" />
          <Text style={styles.loadingText}>
            {statusMessage ||
              (isMeal ? 'Analyzing your plate…' : 'Working on your photo…')}
          </Text>
        </View>
      ) : null}

      {!isMeal && fridgePhase === 'photoReview' ? (
        <View
          style={[
            styles.fridgeFlowOverlay,
            { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 20) + 12 },
          ]}
        >
          <View style={styles.fridgeFlowHeaderRow}>
            <Pressable
              style={styles.fridgeFlowIconBtn}
              onPress={() => navigation.goBack()}
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>
          <Text style={styles.photoReviewTitle}>
            Photo {fridgeQueuedUris.length} Captured!
          </Text>
          <Text style={styles.photoReviewSub}>
            Add up to {MAX_FRIDGE_PHOTOS_FOR_VISION} angles for a more complete scan.
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbRow}
          >
            {fridgeQueuedUris.map((uri) => (
              <View key={uri} style={styles.thumbCell}>
                <Image source={{ uri }} style={styles.thumbImage} />
                <Pressable
                  style={styles.thumbRemove}
                  onPress={() => removeFridgeQueuedUri(uri)}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle" size={28} color={colors.text} />
                </Pressable>
              </View>
            ))}
          </ScrollView>

          <View style={styles.photoReviewSpacer} />

          <View style={styles.photoReviewActions}>
            <Pressable
              style={styles.secondaryCta}
              onPress={() => setFridgePhase('camera')}
            >
              <Text style={styles.secondaryCtaText}>Take Another Photo</Text>
            </Pressable>
            <Pressable
              style={styles.primaryCta}
              onPress={runFridgeQueueAnalysis}
            >
              <Text style={styles.primaryCtaText}>
                Done – Process {fridgeQueuedUris.length} Photo
                {fridgeQueuedUris.length === 1 ? '' : 's'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <FridgeProcessingOverlay
        visible={!isMeal && fridgePhase === 'processing'}
        detail={processDetail}
        visionOnly
      />

      {!isMeal && fridgePhase === 'ingredientsReview' ? (
        <View
          style={[
            styles.fridgeResultsRoot,
            { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={styles.fridgeResultsHeader}>
            <Pressable
              style={styles.fridgeResultsBack}
              onPress={clearIngredientReviewAndExit}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={26} color={colors.text} />
            </Pressable>
            <View style={styles.fridgeResultsHeaderText}>
              <Text style={styles.fridgeResultsTitle}>Review Fridge Ingredients</Text>
              <Text style={styles.fridgeResultsCount}>
                Items ({ingredientsReviewList.length})
              </Text>
            </View>
            <View style={{ width: 34 }} />
          </View>

          <ScrollView
            style={styles.fridgeResultsScroll}
            contentContainerStyle={styles.fridgeResultsScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.chipsWrap}>
              {ingredientsReviewList.map((item, index) => (
                <View key={`${item.name}-${index}`} style={styles.chip}>
                  <Text style={styles.chipEmoji}>{item.emoji}</Text>
                  <Text style={styles.chipLabel} numberOfLines={2}>
                    {titleCaseWords(item.name)}
                  </Text>
                </View>
              ))}
            </View>

            <Pressable
              style={styles.addMissingToggle}
              onPress={() => setShowAddMissedRow((v) => !v)}
            >
              <Text style={styles.addMissingToggleText}>Add Missing Items</Text>
              <Ionicons
                name={showAddMissedRow ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={colors.accentOrange}
              />
            </Pressable>

            {showAddMissedRow ? (
              <View style={styles.addMissedBlock}>
                <Text style={styles.addMissedHint}>
                  Type items separated by commas (e.g. cilantro, feta, orange juice). They are
                  added instantly — recipe search runs when you tap Find Recipes.
                </Text>
                <View style={styles.modalAddRow}>
                  <TextInput
                    style={styles.modalAddInput}
                    value={extraIngredientText}
                    onChangeText={setExtraIngredientText}
                    placeholder="+ Add item"
                    placeholderTextColor={colors.textSecondary}
                    returnKeyType="done"
                    blurOnSubmit
                    onSubmitEditing={addTypedMissedIngredients}
                  />
                  <Pressable style={styles.modalAddBtn} onPress={addTypedMissedIngredients}>
                    <Text style={styles.modalAddBtnText}>Add</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </ScrollView>

          <Pressable style={styles.findRecipesBtn} onPress={handleFindRecipes}>
            <Text style={styles.findRecipesBtnText}>Find Recipes</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const CORNER = 28;
const THICK = 4;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: '#000',
  },
  permissionBox: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#111',
  },
  permissionText: {
    color: '#EEE',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
  },
  permissionBtn: {
    backgroundColor: '#FFF',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 16,
  },
  permissionBtnText: {
    fontWeight: '700',
    color: colors.text,
  },
  goBack: {
    color: '#AAA',
    fontSize: 15,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    zIndex: 2,
    gap: 8,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    maxWidth: 220,
    backgroundColor: colors.overlay,
    borderRadius: 22,
    padding: 4,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  segText: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  segTextActive: {
    color: '#FFF',
  },
  circleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: { opacity: 0.45 },
  reticleWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  reticle: {
    width: '78%',
    aspectRatio: 0.85,
    maxWidth: 340,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: '#FFF',
  },
  tl: {
    top: 0,
    left: 0,
    borderTopWidth: THICK,
    borderLeftWidth: THICK,
    borderTopLeftRadius: 6,
  },
  tr: {
    top: 0,
    right: 0,
    borderTopWidth: THICK,
    borderRightWidth: THICK,
    borderTopRightRadius: 6,
  },
  bl: {
    bottom: 0,
    left: 0,
    borderBottomWidth: THICK,
    borderLeftWidth: THICK,
    borderBottomLeftRadius: 6,
  },
  br: {
    bottom: 0,
    right: 0,
    borderBottomWidth: THICK,
    borderRightWidth: THICK,
    borderBottomRightRadius: 6,
  },
  scanLabel: {
    backgroundColor: colors.overlay,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  scanLabelText: {
    color: '#FFF',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  hint: {
    color: '#FFF',
    fontSize: 16,
    marginTop: 24,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  subHint: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 13,
    marginTop: 10,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 28,
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 28,
    zIndex: 2,
  },
  sideControl: {
    alignItems: 'center',
    gap: 8,
    width: 72,
  },
  sideLabel: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 5,
    borderColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFF',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    gap: 16,
    paddingHorizontal: 32,
  },
  loadingText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 22,
  },
  fridgeFlowOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 55,
    backgroundColor: colors.surface,
    paddingHorizontal: 22,
    flexDirection: 'column',
  },
  fridgeFlowHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  fridgeFlowIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  photoReviewTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    marginTop: 4,
  },
  photoReviewSub: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  thumbRow: {
    paddingVertical: 28,
    gap: 14,
    alignItems: 'center',
  },
  thumbCell: {
    position: 'relative',
    marginRight: 14,
  },
  thumbImage: {
    width: 96,
    height: 96,
    borderRadius: 14,
    backgroundColor: colors.border,
  },
  thumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: colors.surface,
    borderRadius: 14,
  },
  photoReviewSpacer: {
    flex: 1,
    minHeight: 16,
  },
  photoReviewActions: {
    gap: 12,
  },
  secondaryCta: {
    borderWidth: 2,
    borderColor: colors.text,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  secondaryCtaText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  primaryCta: {
    backgroundColor: colors.text,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryCtaText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFF',
  },
  fridgeResultsRoot: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 55,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    flexDirection: 'column',
  },
  fridgeResultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  fridgeResultsBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  fridgeResultsHeaderText: {
    flex: 1,
  },
  fridgeResultsTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  fridgeResultsCount: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 4,
    fontWeight: '600',
  },
  fridgeResultsScroll: {
    flex: 1,
  },
  fridgeResultsScrollContent: {
    paddingBottom: 20,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '100%',
  },
  chipEmoji: {
    fontSize: 18,
  },
  chipLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  addMissingToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    paddingVertical: 12,
  },
  addMissingToggleText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.accentOrange,
  },
  addMissedBlock: {
    marginTop: 4,
  },
  addMissedHint: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 10,
    lineHeight: 18,
  },
  findRecipesBtn: {
    marginTop: 8,
    backgroundColor: '#000',
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: 'center',
  },
  findRecipesBtnText: {
    color: '#FFF',
    fontSize: 17,
    fontWeight: '800',
  },
  modalAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  modalAddInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.background,
  },
  modalAddBtn: {
    backgroundColor: colors.text,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  modalAddBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
