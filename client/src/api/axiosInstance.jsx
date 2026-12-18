import axios from "axios";
import { Capacitor } from "@capacitor/core";
import { normalizeApiError } from "../utils/messages";
import { toast } from "../components/ui/Toast";
import { APP_TARGET, APP_PLATFORM, isNativePlatform } from "../config/appTarget";
import {
    setAuthItem,
    getAuthItem,
    removeAuthItem,
    clearCurrentAuthSession
} from "../utils/authStorage";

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

const isLocalViteDev =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
    !Capacitor.isNativePlatform();

const API_BASE_URL = isLocalViteDev
    ? "/api"
    : (import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api"));

const api = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: 45000,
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

        const token = getAuthItem("token");
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        config.headers['x-app-target'] = APP_TARGET;
        config.headers['x-app-platform'] = APP_PLATFORM;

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
    clearCurrentAuthSession();

    toast.error("Session expired. Please log in again.", { id: "session-expired", title: "Session Expired" });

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
                    const storedRefreshToken = isNativePlatform() ? getAuthItem("refreshToken") : null;
                    // Use standard axios with credentials to pass target-scoped HttpOnly refresh cookie (or body token on native Android)
                    const { data } = await axios.post(
                        `${API_BASE_URL}/auth/refresh-token`,
                        {
                            appTarget: APP_TARGET,
                            ...(storedRefreshToken ? { refreshToken: storedRefreshToken } : {})
                        },
                        {
                            withCredentials: true,
                            timeout: 30000,
                            headers: {
                                'x-app-target': APP_TARGET,
                                'x-app-platform': APP_PLATFORM
                            }
                        }
                    );
                    if (data.success && data.token) {
                        setAuthItem("token", data.token, 7);
                        if (isNativePlatform() && data.refreshToken) {
                            setAuthItem("refreshToken", data.refreshToken, 30);
                        } else {
                            removeAuthItem("refreshToken");
                        }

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