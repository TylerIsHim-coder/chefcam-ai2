import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'react-native';
import { yieldToMain } from '../utils/yieldToMain';

const OUT = 1024;

async function getImageDimensions(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (e) => reject(e)
    );
  });
}

async function logFridgeImageStats(phase: 'before' | 'after', uri: string): Promise<void> {
  try {
    const [{ width, height }, info] = await Promise.all([
      getImageDimensions(uri),
      FileSystem.getInfoAsync(uri),
    ]);
    const bytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : null;
    const uriShort = uri.length > 56 ? `${uri.slice(0, 56)}…` : uri;
    console.log(
      `[ChefCam][fridge1024][${phase}] ${width}x${height}px · ${bytes != null ? `${bytes} bytes` : 'size unknown'} · ${uriShort}`
    );
  } catch (e) {
    console.warn(`[ChefCam][fridge1024][${phase}] could not read stats`, e);
  }
}

/**
 * Resize + center-crop to exactly 1024×1024 JPEG (cover) before any base64 encode.
 * Logs dimensions and file size before and after compression.
 */
export async function compressFridgePhotoTo1024Square(uri: string): Promise<string> {
  await logFridgeImageStats('before', uri);
  await yieldToMain();

  const { width: w, height: h } = await getImageDimensions(uri);
  if (w <= 0 || h <= 0) {
    throw new Error('Could not read photo dimensions.');
  }

  const scale = Math.max(OUT / w, OUT / h);
  const rw = Math.max(OUT, Math.round(w * scale));
  const rh = Math.max(OUT, Math.round(h * scale));
  const originX = Math.max(0, Math.floor((rw - OUT) / 2));
  const originY = Math.max(0, Math.floor((rh - OUT) / 2));

  let result = await ImageManipulator.manipulateAsync(
    uri,
    [
      { resize: { width: rw, height: rh } },
      { crop: { originX, originY, width: OUT, height: OUT } },
    ],
    { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
  );
  await yieldToMain();

  let { width: ow, height: oh } = await getImageDimensions(result.uri);
  if (ow !== OUT || oh !== OUT) {
    console.warn('[ChefCam][fridge1024] output not 1024²:', ow, oh, '— applying corrective resize');
    const fixed = await ImageManipulator.manipulateAsync(
      result.uri,
      [{ resize: { width: OUT, height: OUT } }],
      { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
    );
    if (fixed.uri !== result.uri) {
      await FileSystem.deleteAsync(result.uri, { idempotent: true });
    }
    result = fixed;
    const d2 = await getImageDimensions(result.uri);
    ow = d2.width;
    oh = d2.height;
    await yieldToMain();
  }

  await logFridgeImageStats('after', result.uri);
  await yieldToMain();
  if (ow !== OUT || oh !== OUT) {
    console.warn('[ChefCam][fridge1024] still not 1024² after fix:', ow, oh);
  }

  return result.uri;
}
