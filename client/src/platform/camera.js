import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { isNativePlatform } from '../config/appTarget';

/**
 * Capture or pick an image using native Android Camera / Photo Picker
 * and return a standard Web File object compatible with existing FormData upload services.
 */
export const pickImageAsFile = async (filenamePrefix = 'upload') => {
  if (!isNativePlatform()) {
    return null;
  }

  const photo = await Camera.getPhoto({
    quality: 85,
    allowEditing: false,
    resultType: CameraResultType.Base64,
    source: CameraSource.Prompt,
  });

  if (!photo?.base64String) {
    return null;
  }

  const format = photo.format || 'jpeg';
  const byteString = atob(photo.base64String);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: `image/${format}` });
  return new File([blob], `${filenamePrefix}-${Date.now()}.${format}`, {
    type: `image/${format}`,
  });
};
