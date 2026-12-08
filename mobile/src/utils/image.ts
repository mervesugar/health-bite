// mobile/src/utils/image.ts — FR-4.3.1, CI-3.4.5, NFR-5.1.3
/**
 * Görüntü yüklemeden önce istemcide uzun kenar ≤ 2000 px'e küçültülür ve JPEG olarak sıkıştırılır
 * (yükleme süresi ve 10 MB sınırı — CI-3.4.5). Fiş görseli cihazda saklanmaz; yalnızca geçici
 * önbellek dosyası kullanılır.
 */
import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const MAX_EDGE_PX = 2000;

export function targetSize(width: number, height: number): { width?: number; height?: number } {
  if (Math.max(width, height) <= MAX_EDGE_PX) {
    return {};
  }
  return width >= height ? { width: MAX_EDGE_PX } : { height: MAX_EDGE_PX };
}

export async function prepareImage(uri: string, width: number, height: number): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  const size = targetSize(width, height);
  if (size.width || size.height) {
    context.resize(size);
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return saved.uri;
}

export async function imageForm(uri: string, field = 'image'): Promise<FormData> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    // Tarayıcıda görüntü bir blob:/data: adresidir; FormData gerçek Blob ister.
    const blob = await (await fetch(uri)).blob();
    form.append(field, blob, 'goruntu.jpg');
    return form;
  }
  // React Native FormData dosya nesnesi: { uri, name, type }.
  form.append(field, { uri, name: 'goruntu.jpg', type: 'image/jpeg' } as unknown as Blob);
  return form;
}

/** QR içeriğinden GTIN çıkarır (FR-4.4.1, FR-4.4.8); bağlantı açılmaz. */
export function gtinFromCode(type: string, data: string): string | null {
  const text = data.trim();
  if (type !== 'qr') {
    return /^\d{8}$|^\d{12,13}$/.test(text) ? text : null;
  }
  if (/^\d{8}$|^\d{12,14}$/.test(text)) {
    return text.length === 14 && text.startsWith('0') ? text.slice(1) : text;
  }
  const match = /(?:\/01\/|\(01\)|^01)(\d{14})/.exec(text);
  if (match) {
    return match[1].startsWith('0') ? match[1].slice(1) : match[1];
  }
  return null;
}

/** FR-4.4.2: elle girişte yalnızca 8, 12 veya 13 hane. */
export function isValidManualBarcode(value: string): boolean {
  return /^(\d{8}|\d{12}|\d{13})$/.test(value.trim());
}
