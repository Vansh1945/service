import axios from "axios";
import { normalizeApiError } from "../utils/messages";
import { toast } from "../components/ui/Toast";

// Track pending requests to prevent duplicates
const pendingRequests = new Map();

// Variables for refresh token logic
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
    failedQueue.forEach(prom => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token);
        }
    });
    failedQueue = [];
};

const getRequestKey = (config) => {
    const { method, url, data, params } = config;
    let serializedData = "";
    if (data instanceof FormData) {
        const tempObj = {};
        for (const [key, value] of data.entries()) {
            if (value instanceof File) {
                tempObj[key] = `${value.name}:${value.size}`;
            } else {
                tempObj[key] = value;
            }
        }
        serializedData = JSON.stringify(tempObj);
    } else if (typeof data === 'string') {
        serializedData = data;
    } else {
        serializedData = JSON.stringify(data);
    }
    return `${method}:${url}:${serializedData}:${JSON.stringify(params)}`;
};

const setCookie = (name, value, days = 30) => {
    let expires = "";
    const effectiveDays = (days === null || days === false) ? null : (days || 30);
    if (effectiveDays) {
        const date = new Date();
        date.setTime(date.getTime() + (effectiveDays * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    const strVal = typeof value === 'object' ? JSON.stringify(value) : (value || "");
    document.cookie = `${name}=${encodeURIComponent(strVal)}${expires}; path=/; SameSite=Lax${secure}`;
    try {
        if (value) {
            localStorage.setItem(name, strVal);
        } else {
            localStorage.removeItem(name);
        }
    } catch (e) {}
};

const getCookie = (name) => {
    const nameEQ = name + "=";
    const ca = document.cookie.split(';');
    for (let i = 0; i < ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) {
            try {
                return decodeURIComponent(c.substring(nameEQ.length, c.length));
            } catch (e) {
                console.error(e);
                return c.substring(nameEQ.length, c.length);
            }
        }
    }
    try {
        const localVal = localStorage.getItem(name);
        if (localVal) return localVal;
    } catch (e) {}
    return null;
};

const eraseCookie = (name) => {
    document.cookie = name + '=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax';
    try {
        localStorage.removeItem(name);
    } catch (e) {}
};

const api = axios.create({
    baseURL: import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api"),
    withCredentials: true,
    timeout: 20000,
});

// Add a request interceptor to include the auth token and prevent duplicates
api.interceptors.request.use(
    (config) => {
        // Prevent duplicate concurrent mutation requests
        if (['post', 'put', 'patch', 'delete'].includes(config.method)) {
            // Skip duplicate check for notification token saving to avoid CancelledError
            const isSaveToken = config.url && config.url.includes('/notifications/save-token');
            if (!isSaveToken) {
                const key = getRequestKey(config);
                if (pendingRequests.has(key)) {
                    const controller = new AbortController();
                    config.signal = controller.signal;
                    controller.abort("Duplicate request blocked");
                } else {
                    pendingRequests.set(key, true);
                }
            }
        }

        const token = getCookie("token");
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        // Attach secure, non-personally-identifiable device characteristics for SHA-256 fingerprinting
        try {
            config.headers['x-device-screenresolution'] = `${window.screen.width || 0}x${window.screen.height || 0}`;
            config.headers['x-device-timezone'] = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
            config.headers['x-device-language'] = window.navigator.language || '';
            config.headers['x-device-platform'] = window.navigator.platform || '';
            config.headers['x-device-hardwareconcurrency'] = String(window.navigator.hardwareConcurrency || 0);
            config.headers['x-device-devicememory'] = String(window.navigator.deviceMemory || 0);
        } catch (e) {
            console.warn("Failed to capture browser telemetry headers:", e);
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

const optimizeCloudinaryUrls = (data) => {
    if (!data) return data;
    if (typeof data === 'string') {
        if (data.startsWith('http') && data.includes('res.cloudinary.com')) {
            if (data.includes('/s--')) return data;
            if (data.includes('/image/upload/')) {
                if (!data.includes('/image/upload/f_auto,q_auto,w_800/')) {
                    return data.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_800/');
                }
            } else if (data.includes('/upload/') && !data.includes('/raw/upload/') && !data.includes('/video/upload/')) {
                if (!data.includes('/upload/f_auto,q_auto,w_800/')) {
                    return data.replace('/upload/', '/upload/f_auto,q_auto,w_800/');
                }
            }
        }
        return data;
    }
    if (Array.isArray(data)) {
        return data.map(item => optimizeCloudinaryUrls(item));
    }
    if (typeof data === 'object') {
        if (data instanceof Date || data instanceof RegExp || data instanceof ArrayBuffer || (typeof Blob !== 'undefined' && data instanceof Blob)) {
            return data;
        }
        const optimized = {};
        for (const key in data) {
            if (Object.prototype.hasOwnProperty.call(data, key)) {
                optimized[key] = optimizeCloudinaryUrls(data[key]);
            }
        }
        return optimized;
    }
    return data;
};

const handleSessionExpiry = () => {
    eraseCookie("token");
    eraseCookie("refreshToken");
    eraseCookie("role");
    eraseCookie("user");
    const keysToPreserve = [
        "persistentDeviceId",
        "tempFcmToken",
        "fcmToken",
        "installMode",
        "installRole",
        "raj_public_remote_config_v1"
    ];
    const preserved = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (keysToPreserve.includes(key) || key.startsWith("app_version_") || key.startsWith("branding_"))) {
            preserved[key] = localStorage.getItem(key);
        }
    }
    localStorage.clear();
    sessionStorage.clear();
    Object.entries(preserved).forEach(([k, v]) => {
        if (v !== null && v !== undefined) {
            localStorage.setItem(k, v);
        }
    });

    toast.error("Session expired. Please log in again.", { title: "Session Expired" });

    if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
    }
};

// Cleanup pending requests on response
api.interceptors.response.use(
    (response) => {
        if (['post', 'put', 'patch', 'delete'].includes(response.config.method)) {
            pendingRequests.delete(getRequestKey(response.config));
        }
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('raj:server-recovered'));
        }
        if (response.data && response.config.responseType !== 'blob' && response.config.responseType !== 'arraybuffer') {
            response.data = optimizeCloudinaryUrls(response.data);
        }
        return response;
    },
    async (error) => {
        if (axios.isCancel(error)) {
            error.message = 'silent_cancel';
            return Promise.reject(error);
        }

        const originalRequest = error.config;

        if (error.config && ['post', 'put', 'patch', 'delete'].includes(error.config.method)) {
            pendingRequests.delete(getRequestKey(error.config));
        }

        // Distinguish Maintenance 503 vs genuine Backend Outage (502/503/504/Network/Timeout)
        if (typeof window !== 'undefined') {
            const status = error.response?.status;
            if (status === 503 && error.response?.data?.maintenance) {
                window.dispatchEvent(new CustomEvent('raj:maintenance-active', { detail: error.response.data }));
            } else if (
                status === 502 ||
                status === 504 ||
                (status === 503 && !error.response?.data?.maintenance) ||
                (!error.response && (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK' || error.message === 'Network Error'))
            ) {
                window.dispatchEvent(new CustomEvent('raj:server-outage', {
                    detail: { isOffline: typeof navigator !== 'undefined' && !navigator.onLine, status }
                }));
            }
        }

        // Attach normalized error object to error instance for caller consumption
        const normalized = normalizeApiError(error);
        error.normalizedError = normalized;

        const isAuthEndpoint = originalRequest?.url?.includes('/auth/') || originalRequest?.url?.includes('/register');
        const skipToast = originalRequest?.skipErrorToast || originalRequest?.headers?.['x-skip-error-toast'] || isAuthEndpoint;

        // Global toast handlers for 403, 429, and 500-599 errors if not explicitly suppressed
        if (!skipToast) {
            if (normalized.isForbidden) {
                toast.error(normalized.message, { title: normalized.title });
            } else if (normalized.isRateLimited) {
                toast.warning(normalized.message, { title: normalized.title });
            } else if (normalized.isServerError && !originalRequest?._retry) {
                toast.error(normalized.message, { title: normalized.title });
            }
        }

        // Standardized 401 Unauthenticated Handling
        if (error.response?.status === 401) {
            if (!originalRequest._retry && !isAuthEndpoint) {
                if (isRefreshing) {
                    try {
                        const token = await new Promise((resolve, reject) => {
                            failedQueue.push({ resolve, reject });
                        });
                        originalRequest.headers.Authorization = `Bearer ${token}`;
                        return api(originalRequest);
                    } catch (err) {
                        return Promise.reject(err);
                    }
                }

                originalRequest._retry = true;
                isRefreshing = true;

                try {
                    // Use standard axios with credentials to pass HttpOnly refresh cookie
                    const { data } = await axios.post(
                        `${import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api")}/auth/refresh-token`,
                        {},
                        { withCredentials: true }
                    );
                    if (data.success && data.token) {
                        setCookie("token", data.token, 7);
                        eraseCookie("refreshToken");

                        api.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
                        originalRequest.headers.Authorization = `Bearer ${data.token}`;

                        processQueue(null, data.token);
                        isRefreshing = false;
                        return api(originalRequest);
                    } else {
                        throw new Error("Refresh failed");
                    }
                } catch (err) {
                    processQueue(err, null);
                    isRefreshing = false;
                    handleSessionExpiry();
                    return Promise.reject(err);
                }
            } else if (!isAuthEndpoint && originalRequest._retry) {
                handleSessionExpiry();
            }
        }

        return Promise.reject(error);
    }
);

export default api;