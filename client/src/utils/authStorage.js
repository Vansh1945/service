import { APP_TARGET, isWebTarget } from "../config/appTarget";

const KEY_PREFIX = isWebTarget ? "raj_web_" : `raj_${APP_TARGET}_`;

const getScopedKey = (name) => `${KEY_PREFIX}${name}`;

export const setAuthItem = (name, value, days = 30) => {
  const scopedKey = getScopedKey(name);
  const strVal = typeof value === "object" ? JSON.stringify(value) : (value || "");

  try {
    if (value) {
      localStorage.setItem(scopedKey, strVal);
    } else {
      localStorage.removeItem(scopedKey);
    }
  } catch (e) {}

  // On web, keep legacy cookie/localStorage only if needed for non-conflicting single-origin compat,
  // but never write un-scoped auth keys for native targets.
  try {
    let expires = "";
    const effectiveDays = (days === null || days === false) ? null : (days || 30);
    if (effectiveDays) {
      const date = new Date();
      date.setTime(date.getTime() + (effectiveDays * 24 * 60 * 60 * 1000));
      expires = "; expires=" + date.toUTCString();
    }
    const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
    if (value) {
      document.cookie = `${scopedKey}=${encodeURIComponent(strVal)}${expires}; path=/; SameSite=Lax${secure}`;
    } else {
      document.cookie = `${scopedKey}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
    }
  } catch (e) {}
};

export const getAuthItem = (name) => {
  const scopedKey = getScopedKey(name);

  try {
    const localVal = localStorage.getItem(scopedKey);
    if (localVal) return localVal;
  } catch (e) {}

  try {
    const nameEQ = scopedKey + "=";
    const ca = document.cookie.split(";");
    for (let i = 0; i < ca.length; i++) {
      let c = ca[i];
      while (c.charAt(0) === " ") c = c.substring(1, c.length);
      if (c.indexOf(nameEQ) === 0) {
        try {
          return decodeURIComponent(c.substring(nameEQ.length, c.length));
        } catch {
          return c.substring(nameEQ.length, c.length);
        }
      }
    }
  } catch (e) {}

  // One-time migration fallback for existing web sessions stored under legacy un-scoped keys
  if (isWebTarget) {
    try {
      const legacyVal = localStorage.getItem(name);
      if (legacyVal) {
        localStorage.setItem(scopedKey, legacyVal);
        return legacyVal;
      }
    } catch (e) {}
  }

  return null;
};

export const removeAuthItem = (name) => {
  const scopedKey = getScopedKey(name);
  try {
    localStorage.removeItem(scopedKey);
    if (isWebTarget) {
      localStorage.removeItem(name);
    }
  } catch (e) {}
  try {
    document.cookie = `${scopedKey}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
    if (isWebTarget) {
      document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
    }
  } catch (e) {}
};

export const clearCurrentAuthSession = () => {
  removeAuthItem("token");
  removeAuthItem("refreshToken");
  removeAuthItem("role");
  removeAuthItem("user");
};
