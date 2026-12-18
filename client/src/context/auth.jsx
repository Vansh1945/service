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
import { APP_TARGET, isNativePlatform, isRoleAllowedInAppTarget } from "../config/appTarget";
import { applyThemeSettings, initThemePreferenceObserver } from "../utils/themeManager";
import {
    readCachedRemoteConfig,
    writeCachedRemoteConfig,
    resolveBrandingForTarget
} from "../utils/remoteConfigCache";

import {
    setAuthItem,
    getAuthItem,
    removeAuthItem,
    clearCurrentAuthSession
} from "../utils/authStorage";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const navigate = useNavigate();
    const loc = useLocation();
    const API = import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api");
    const API_URL_IMAGE = import.meta.env.VITE_BACKEND_URL ? import.meta.env.VITE_BACKEND_URL.replace('/api', '') : window.location.origin;

    // State management (target-scoped storage so Customer & Provider sessions never collide)
    const [token, setToken] = useState(() => getAuthItem("token") || null);
    const [refreshToken, setRefreshToken] = useState(() => getAuthItem("refreshToken") || null);
    const [role, setRole] = useState(() => getAuthItem("role") || null);
    const [user, setUser] = useState(() => {
        try {
            const userData = getAuthItem("user");
            return userData ? JSON.parse(userData) : null;
        } catch (error) {
            console.error(error);
            return null;
        }
    });

    const [systemSettings, setSystemSettings] = useState(() => readCachedSystemSettings());
    const [remoteConfig, setRemoteConfig] = useState(() => readCachedRemoteConfig());
    const [activeBranding, setActiveBranding] = useState(() => {
        const currentRole = (APP_TARGET === 'customer' || APP_TARGET === 'provider' || APP_TARGET === 'admin')
            ? APP_TARGET
            : (getAuthItem("role") || "customer");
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

    // Detect layout branding role reactively from APP_TARGET (native/isolated) or loc.pathname (web)
    const currentBrandingRole = useMemo(() => {
        if (APP_TARGET === 'customer') return 'customer';
        if (APP_TARGET === 'provider') return 'provider';
        if (APP_TARGET === 'admin') return 'admin';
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
        if (APP_TARGET === 'admin') return 'admin';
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
                const roleErrMsg = APP_TARGET === 'customer'
                    ? 'This app is for Customers only. Please use the Raj Electrical Partner app or web portal.'
                    : APP_TARGET === 'admin'
                        ? 'Only Administrator accounts can sign in to the Admin Portal.'
                        : 'This app is for Service Providers only. Please use the Raj Electrical Services app or web portal.';
                showToast(roleErrMsg, 'error');
                return false;
            }

            const userObj = {
                ...userData,
                _id: decodedToken.id,
                isAdmin: userData?.isAdmin || decodedToken.isAdmin || false
            };

            // Save to target-scoped storage (30 days persistent)
            const cookieDays = rememberMe === false ? null : 30;
            setAuthItem("token", newToken, cookieDays);
            if (isNativePlatform() && newRefreshToken) {
                setAuthItem("refreshToken", newRefreshToken, cookieDays);
            } else {
                removeAuthItem("refreshToken");
            }
            setAuthItem("role", finalRole, cookieDays);
            setAuthItem("user", JSON.stringify(userObj), cookieDays);

            // Update state
            setToken(newToken);
            setRefreshToken(isNativePlatform() ? (newRefreshToken || null) : null);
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

            return true;
        } catch (error) {
            console.error("Login error:", error);
            showToast(error.message || 'Login failed', 'error');
            logoutUser(false);
            return false;
        }
    };

    // Logout function (scoped to current app target — never wipes unrelated sessions)
    const logoutUser = (showNotification = true) => {
        const fcmKey = APP_TARGET === 'web' ? 'fcmToken' : `fcmToken_${APP_TARGET}`;
        const currentFcmToken = localStorage.getItem(fcmKey) || localStorage.getItem("fcmToken");
        const storedRefreshToken = isNativePlatform() ? getAuthItem("refreshToken") : undefined;

        clearCurrentAuthSession();

        setToken(null);
        setRefreshToken(null);
        setRole(null);
        setUser(null);
        if (showNotification) {
            showToast('Logged out successfully');
        }
        navigate('/login');

        // Execute backend logout API in the background to clear target-scoped HttpOnly refresh cookie & disassociate FCM token
        AuthService.logoutApi({
            fcmToken: currentFcmToken || undefined,
            refreshToken: storedRefreshToken || undefined,
            appTarget: APP_TARGET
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
                    setAuthItem("user", JSON.stringify(userObj), 7);
                    return userObj;
                }
            }
        } catch (error) {
            console.error("Failed to refresh session data:", error);
            if (error.response?.status === 401) {
                logoutUser(false);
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
            setAuthItem("user", JSON.stringify(newUser), 7);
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
