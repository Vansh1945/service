import { createContext, useContext, useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import { toast } from "../components/ui/Toast";
import { normalizeApiError } from "../utils/messages";

import * as AdminService from "../services/AdminService";
import * as ProviderService from "../services/ProviderService";
import * as CustomerService from "../services/CustomerService";
import * as AuthService from "../services/AuthService";
import * as SystemService from "../services/SystemService";

import {
    SYSTEM_SETTINGS_UPDATED_EVENT,
    readCachedSystemSettings,
    writeSystemSettingsCache
} from "../utils/systemSettingsCache";
import { APP_TARGET, isRoleAllowedInAppTarget } from "../config/appTarget";
import { applyThemeSettings, initThemePreferenceObserver } from "../utils/themeManager";
import {
    readCachedRemoteConfig,
    writeCachedRemoteConfig,
    resolveBrandingForTarget
} from "../utils/remoteConfigCache";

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

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const navigate = useNavigate();
    const loc = useLocation();
    const API = import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api");
    const API_URL_IMAGE = import.meta.env.VITE_BACKEND_URL ? import.meta.env.VITE_BACKEND_URL.replace('/api', '') : window.location.origin;

    // State management
    const [token, setToken] = useState(() => getCookie("token") || null);
    const [refreshToken, setRefreshToken] = useState(() => getCookie("refreshToken") || null);
    const [role, setRole] = useState(() => getCookie("role") || null);
    const [user, setUser] = useState(() => {
        try {
            const userData = getCookie("user");
            return userData ? JSON.parse(userData) : null;
        } catch (error) {
            console.error(error);
            return null;
        }
    });

    const [systemSettings, setSystemSettings] = useState(() => readCachedSystemSettings());
    const [remoteConfig, setRemoteConfig] = useState(() => readCachedRemoteConfig());
    const [activeBranding, setActiveBranding] = useState(() => {
        const currentRole = getCookie("role") || "customer";
        try {
            const cached = localStorage.getItem(`branding_${currentRole}`);
            if (cached) {
                const parsed = JSON.parse(cached);
                return parsed.role ? parsed : { ...parsed, role: currentRole };
            }
            return null;
        } catch (error) {
            console.error(error);
            return null;
        }
    });

    // Detect layout branding role reactively from APP_TARGET (native) or loc.pathname (web)
    const currentBrandingRole = useMemo(() => {
        if (APP_TARGET === 'customer') return 'customer';
        if (APP_TARGET === 'provider') return 'provider';
        let currentRole = localStorage.getItem("installRole");
        if (loc.pathname.startsWith("/admin")) {
            currentRole = "admin";
        } else if (loc.pathname.startsWith("/provider")) {
            currentRole = "provider";
        } else if (loc.pathname.startsWith("/customer")) {
            currentRole = "customer";
        }
        if (!currentRole || !["customer", "provider", "admin"].includes(currentRole)) {
            currentRole = "customer";
        }
        return currentRole;
    }, [loc.pathname]);

    // Resolve active theme target ('admin' | 'customer' | 'provider' | 'web')
    const activeThemeTarget = useMemo(() => {
        if (APP_TARGET === 'customer') return 'customer';
        if (APP_TARGET === 'provider') return 'provider';
        if (loc.pathname.startsWith('/admin')) return 'admin';
        if (loc.pathname.startsWith('/customer')) return 'customer';
        if (loc.pathname.startsWith('/provider')) return 'provider';
        return 'web';
    }, [loc.pathname]);

    // Apply cached theme overrides immediately on mount & observe light/dark preference changes
    useEffect(() => {
        initThemePreferenceObserver();
        if (remoteConfig?.themeSettings) {
            applyThemeSettings(remoteConfig.themeSettings, null, activeThemeTarget);
        }
    }, [remoteConfig?.themeSettings, activeThemeTarget]);

    // Lightweight remote config refresh with in-flight deduplication
    const refreshRemoteConfig = useCallback(async (targetOverride) => {
        const target = targetOverride || APP_TARGET;
        if (AuthContext._inFlightRemoteConfig?.[target]) {
            return AuthContext._inFlightRemoteConfig[target];
        }
        const promise = (async () => {
            try {
                const res = await SystemService.getPublicRemoteConfig(target);
                if (res.data?.success && res.data?.data) {
                    const cfg = res.data.data;
                    writeCachedRemoteConfig(cfg);
                    setRemoteConfig(cfg);
                    writeSystemSettingsCache(cfg);
                    setSystemSettings((prev) => ({ ...prev, ...cfg }));
                    if (cfg.themeSettings) {
                        applyThemeSettings(cfg.themeSettings, null, activeThemeTarget);
                    }
                    const resolved = resolveBrandingForTarget(cfg, target);
                    setActiveBranding((prev) => ({ ...(prev || {}), ...resolved, role: target === 'web' ? currentBrandingRole : target }));
                    return cfg;
                }
            } catch (err) {
                // Preserve last known valid cached configuration on network failure
                console.warn("Remote config refresh failed, preserving cached config:", err?.message);
            } finally {
                if (AuthContext._inFlightRemoteConfig) {
                    delete AuthContext._inFlightRemoteConfig[target];
                }
            }
            return null;
        })();
        AuthContext._inFlightRemoteConfig = AuthContext._inFlightRemoteConfig || {};
        AuthContext._inFlightRemoteConfig[target] = promise;
        return promise;
    }, [currentBrandingRole, activeThemeTarget]);

    // Unified setting and branding fetcher (parallelized to eliminate startup waterfall)
    const fetchSystemAndBranding = useCallback(async (targetRole) => {
        const roleToFetch = targetRole || currentBrandingRole;
        try {
            const [, globalRes, brandingRes] = await Promise.allSettled([
                refreshRemoteConfig(APP_TARGET),
                SystemService.getSystemSetting(),
                SystemService.getBrandingSettings(roleToFetch),
            ]);

            if (globalRes.status === 'fulfilled' && globalRes.value?.data?.success) {
                const settingsData = globalRes.value.data.data;
                writeSystemSettingsCache(settingsData);
                setSystemSettings(settingsData);
            }

            if (brandingRes.status === 'fulfilled' && brandingRes.value?.data?.success) {
                const brandingData = { ...brandingRes.value.data.data, role: roleToFetch };
                localStorage.setItem(`branding_${roleToFetch}`, JSON.stringify(brandingData));
                setActiveBranding((prev) => ({ ...(prev || {}), ...brandingData }));
            }
        } catch (error) {
            console.error("Failed to fetch system/branding settings:", error);
        }
    }, [currentBrandingRole, refreshRemoteConfig]);

    // Fetch system and branding data on mount and on branding role changes
    useEffect(() => {
        const cached = localStorage.getItem(`branding_${currentBrandingRole}`);
        if (cached) {
            try {
                const parsed = JSON.parse(cached);
                setActiveBranding(parsed.role ? parsed : { ...parsed, role: currentBrandingRole });
            } catch (e) {
                console.error(e);
            }
        }
        fetchSystemAndBranding(currentBrandingRole);
    }, [currentBrandingRole, fetchSystemAndBranding]);

    useEffect(() => {
        const handleSystemSettingsUpdated = (event) => {
            const updated = event?.detail || readCachedSystemSettings();
            setSystemSettings({ ...updated });
        };

        const handleBrandingUpdated = (event) => {
            if (event.detail?.role === currentBrandingRole) {
                setActiveBranding(event.detail.data);
            }
        };

        window.addEventListener(SYSTEM_SETTINGS_UPDATED_EVENT, handleSystemSettingsUpdated);
        window.addEventListener("brandingUpdated", handleBrandingUpdated);

        return () => {
            window.removeEventListener(SYSTEM_SETTINGS_UPDATED_EVENT, handleSystemSettingsUpdated);
            window.removeEventListener("brandingUpdated", handleBrandingUpdated);
        };
    }, [currentBrandingRole]);

    // Deep link state
    const [isDeepLink, setIsDeepLink] = useState(false);
    const [intendedRoute, setIntendedRoute] = useState(null);

    // Check if token is expired
    const isTokenExpired = (token) => {
        if (!token) return true;
        try {
            const decoded = jwtDecode(token);
            return decoded.exp * 1000 < Date.now();
        } catch (error) {
            console.error(error);
            return true;
        }
    };

    // Memoized admin check
    const isAdmin = useMemo(() => {
        if (!token) return false;
        try {
            const decoded = jwtDecode(token);
            return decoded.role === 'admin' || decoded.isAdmin === true;
        } catch (error) {
            console.error(error);
            return false;
        }
    }, [token]);

    // Toast notification with automatic human-readable error sanitization
    const showToast = useCallback((rawMessage, type = 'success') => {
        if (!rawMessage || rawMessage === 'silent_cancel' || rawMessage === 'canceled' || rawMessage === 'Duplicate request blocked') {
            return;
        }

        let message = rawMessage;
        let toastType = type;

        if (typeof rawMessage === 'object' || (typeof rawMessage === 'string' && (type === 'error' || rawMessage.startsWith('Error:') || rawMessage.includes('Mongo') || rawMessage.includes('Axios') || rawMessage.includes('500') || rawMessage.includes('Cast') || rawMessage.includes('ObjectId')))) {
            const normalized = normalizeApiError(rawMessage);
            message = normalized.message;
            if (type === 'error' || normalized.isServerError || normalized.isNetworkError || normalized.isAuthError || normalized.isForbidden) {
                toastType = 'error';
            }
        }

        toast[toastType](message, {
            position: "top-right",
            autoClose: 2000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
            progress: undefined,
        });
    }, []);

    const loginUser = async (newToken, newRole, userData, newRefreshToken = null, rememberMe = true) => {
        try {
            if (isTokenExpired(newToken)) {
                throw new Error("Token is invalid or expired");
            }

            const decodedToken = jwtDecode(newToken);
            const finalRole = (userData?.isAdmin || decodedToken.isAdmin) ? 'admin' : newRole;

            if (!isRoleAllowedInAppTarget(finalRole)) {
                throw new Error(
                    APP_TARGET === 'customer'
                        ? 'This app is for Customers only. Please use the Raj Electrical Partner app or web portal.'
                        : 'This app is for Service Providers only. Please use the Raj Electrical Services app or web portal.'
                );
            }

            const userObj = {
                ...userData,
                _id: decodedToken.id,
                isAdmin: userData?.isAdmin || decodedToken.isAdmin || false
            };

            // Save to cookies & localStorage securely (30 days persistent)
            const cookieDays = rememberMe === false ? null : 30;
            setCookie("token", newToken, cookieDays);
            eraseCookie("refreshToken");
            setCookie("role", finalRole, cookieDays);
            setCookie("user", JSON.stringify(userObj), cookieDays);

            // Update state
            setToken(newToken);
            setRole(finalRole);
            setUser(userObj);

            // Associate existing installation record with authenticated user (non-blocking)
            import("../services/appAnalyticsTracker")
              .then((m) => m.syncInstallation?.())
              .catch(() => {});

            // Check for redirectTo query parameter
            const urlParams = new URLSearchParams(window.location.search);
            const redirectTo = urlParams.get('redirectTo');

            if (intendedRoute) {
                const target = intendedRoute;
                setIntendedRoute(null);
                navigate(target, { replace: true });
            } else if (redirectTo) {
                navigate(redirectTo, { replace: true });
            } else {
                // Redirect based on role
                if (finalRole === 'admin' || userObj.isAdmin) {
                    navigate('/admin/dashboard', { replace: true });
                } else if (finalRole === 'provider') {
                    if (userObj.profileComplete === false) {
                        navigate('/register-provider', { replace: true });
                    } else if (userObj.approved === false) {
                        navigate('/provider/profile', { replace: true });
                    } else if (!userObj.testPassed) {
                        navigate('/provider/test', { replace: true });
                    } else {
                        navigate('/provider/dashboard', { replace: true });
                    }
                } else {
                    navigate('/customer/services', { replace: true });
                }
            }

        } catch (error) {
            console.error("Login error:", error);
            showToast(error.message || 'Login failed', 'error');
            logoutUser();
        }
    };

    // Logout function
    const logoutUser = (showNotification = true) => {
        const currentFcmToken = localStorage.getItem("fcmToken");

        // Erase auth cookies securely
        eraseCookie("token");
        eraseCookie("refreshToken");
        eraseCookie("role");
        eraseCookie("user");

        // Selective localStorage clear — preserve device identity, remote config cache, and PWA keys
        const preserved = {};
        const keysToPreserve = [
            "persistentDeviceId",
            "tempFcmToken",
            "fcmToken",
            "installMode",
            "installRole",
            "raj_public_remote_config_v1"
        ];

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (keysToPreserve.includes(key) || key.startsWith("app_version_") || key.startsWith("branding_"))) {
                preserved[key] = localStorage.getItem(key);
            }
        }

        localStorage.clear();
        sessionStorage.clear();

        // Restore preserved keys
        Object.entries(preserved).forEach(([k, v]) => {
            if (v !== null && v !== undefined) {
                localStorage.setItem(k, v);
            }
        });

        setToken(null);
        setRefreshToken(null);
        setRole(null);
        setUser(null);
        if (showNotification) {
            showToast('Logged out successfully');
        }
        navigate('/login');

        // Execute backend logout API in the background to clear HttpOnly refresh cookie & disassociate FCM token
        AuthService.logoutApi({
            fcmToken: currentFcmToken || undefined
        }).catch(e => {
            console.warn("Backend background logout failed:", e);
        });
    };

    // Callback to refresh user data from DB
    const refreshUser = useCallback(async () => {
        if (!token || !role) return;

        try {
            let res;
            if (role === 'admin') {
                res = await AdminService.getAdminProfile();
            } else if (role === 'provider') {
                res = await ProviderService.getProfile();
            } else {
                res = await CustomerService.getProfile();
            }

            if (res.data?.success || res.status === 200) {
                const data = res.data;
                const userData = data.admin || data.provider || data.user || data.data;

                if (userData) {
                    const userObj = {
                        ...userData,
                        isAdmin: role === 'admin' || userData.isAdmin
                    };
                    setUser(userObj);
                    setCookie("user", JSON.stringify(userObj), 7);
                    return userObj;
                }
            }
        } catch (error) {
            console.error("Failed to refresh session data:", error);
            if (error.response?.status === 401) {
                logoutUser();
            }
        }
    }, [token, role]);

    // Fetch fresh user data on token or role change
    useEffect(() => {
        refreshUser();
    }, [token, role, refreshUser]);

    // Callback to update user state locally/optimistically
    const updateUserData = useCallback((updatedFields) => {
        setUser(prevUser => {
            if (!prevUser) return prevUser;
            const newUser = { ...prevUser, ...updatedFields };
            setCookie("user", JSON.stringify(newUser), 7);
            return newUser;
        });
    }, []);

    // Context value
    const contextValue = useMemo(() => ({
        token,
        refreshToken,
        role,
        user,
        isAuthenticated: !!token,
        isAdmin,
        isDeepLink,
        setIsDeepLink,
        intendedRoute,
        setIntendedRoute,
        resetDeepLink: () => setIsDeepLink(false),
        loginUser,
        logoutUser,
        refreshUser,
        updateUserData,
        API,
        API_URL_IMAGE,
        showToast,
        isTokenExpired,
        systemSettings,
        remoteConfig,
        activeBranding,
        fetchSystemAndBranding,
        refreshRemoteConfig
    }), [token, refreshToken, role, user, isAdmin, isDeepLink, intendedRoute, API, refreshUser, updateUserData, systemSettings, remoteConfig, activeBranding, fetchSystemAndBranding, refreshRemoteConfig]);

    return (
        <AuthContext.Provider value={contextValue}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
};

export default AuthContext;
