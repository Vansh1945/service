import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativePlatform } from '../config/appTarget';

/**
 * Save a Blob/base64 document to scoped app cache and open the native Android share sheet,
 * or trigger standard browser download on Web.
 */
export const downloadAndShareFile = async ({ blob, filename, title = 'Share Document' }) => {
  if (!blob || !filename) return;

  if (!isNativePlatform()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return;
  }

  const base64Data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  const saved = await Filesystem.writeFile({
    path: filename,
    data: base64Data,
    directory: Directory.Cache,
  });

  await Share.share({
    title,
    url: saved.uri,
    dialogTitle: title,
  });
};
