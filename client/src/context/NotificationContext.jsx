import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { getToken, onMessage } from 'firebase/messaging';
import { messaging, getMessagingInstance } from '../../firebase';
import { useAuth } from './auth';
import { useNavigate } from 'react-router-dom';
import { getSocket } from '../socket/socket';

import * as NotificationService from '../services/NotificationService';
import { toast, ToastContainer } from '../components/ui/Toast';
import { isNativePlatform, APP_TARGET } from '../config/appTarget';
import { initNativePushNotifications } from '../platform/notifications';
import { resolveSafeDeepLink } from '../utils/deepLink';

const NotificationContext = createContext(null);

const getPersistentDeviceId = () => {
    let deviceId = localStorage.getItem('persistentDeviceId');
    if (!deviceId) {
        deviceId = 'device_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        localStorage.setItem('persistentDeviceId', deviceId);
    }
    return deviceId;
};

export const NotificationProvider = ({ children }) => {
    const { token, isAuthenticated, user, role: userRole, isAdmin, setIsDeepLink, setIntendedRoute, API } = useAuth();
    const navigate = useNavigate();
    const [fcmToken, setFcmToken] = useState(null);
    const [notificationPermission, setNotificationPermission] = useState(
        typeof Notification !== 'undefined' ? Notification.permission : 'default'
    );
    const savedTokenRef = useRef(null);
    const activeAudioRef = useRef(null);
    const pendingAudioRef = useRef(null);
    const recentNotifKeysRef = useRef(new Set());
    const hasUserInteractedRef = useRef(false); // Chrome requires user gesture before vibrate
    const [isAlertRinging, setIsAlertRinging] = useState(false);

    const SS_PREFIX = 'seen_notif_';

    const isDuplicateNotification = (...keys) => {
        const validKeys = keys.filter(Boolean).map(String);
        if (validKeys.length === 0) return false;

        const inMemory = validKeys.some(k => recentNotifKeysRef.current.has(k));

        let inSession = false;
        try {
            inSession = validKeys.some(k => sessionStorage.getItem(SS_PREFIX + k) === '1');
        } catch (e) {
            // sessionStorage block or disabled
        }

        const isDup = inMemory || inSession;

        if (!isDup) {
            validKeys.forEach(k => {
                recentNotifKeysRef.current.add(k);
                try {
                    sessionStorage.setItem(SS_PREFIX + k, '1');
                } catch (e) {
                    // quota exceeded or storage disabled
                }
            });

            setTimeout(() => {
                validKeys.forEach(k => recentNotifKeysRef.current.delete(k));
            }, 8000);
        }

        return isDup;
    };

    const playAudio = (audio) => {
        setIsAlertRinging(true);
        pendingAudioRef.current = audio;
        audio.play().then(() => {
            if (pendingAudioRef.current === audio) {
                pendingAudioRef.current = null;
            }
        }).catch((playErr) => {
            console.warn('[FCM/Socket Context] Foreground audio auto-play blocked by browser. Awaiting user interaction.', playErr);
        });
    };

    const playNormalNotificationSound = (soundUrl) => {
        if (soundUrl) {
            try {
                const audio = new Audio(soundUrl);
                audio.play().catch(() => { });
            } catch (e) { }
        }
    };

    const stopBookingAlert = () => {
        setIsAlertRinging(false);
        if (activeAudioRef.current) {
            try {
                activeAudioRef.current.pause();
                activeAudioRef.current.currentTime = 0;
            } catch (audioErr) {
                console.error('[NotificationContext] Error stopping audio:', audioErr);
            }
            activeAudioRef.current = null;
        }
        pendingAudioRef.current = null;
    };

    const startBookingAlert = (soundUrl, duration = 60, repeatAlert = true) => {
        if (activeAudioRef.current && !activeAudioRef.current.paused) {
            console.log('[NotificationContext] Booking alert already playing cleanly, skipping restart.');
            return;
        }

        stopBookingAlert();

        const url = soundUrl || 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav';
        const audio = new Audio(url);
        audio.loop = repeatAlert;
        activeAudioRef.current = audio;

        playAudio(audio);

        if (duration && duration > 0) {
            setTimeout(() => {
                if (activeAudioRef.current === audio) {
                    stopBookingAlert();
                }
            }, duration * 1000);
        }
    };

    // Global listener for interaction to play blocked audio and enable vibrate
    useEffect(() => {
        const handleUserInteraction = () => {
            hasUserInteractedRef.current = true;
            if (pendingAudioRef.current) {
                const audio = pendingAudioRef.current;
                audio.play().then(() => {
                    pendingAudioRef.current = null;
                }).catch(err => {
                    console.error('[Interaction] Failed to play pending audio:', err);
                });
            }
        };

        window.addEventListener('click', handleUserInteraction, { capture: true });
        window.addEventListener('touchstart', handleUserInteraction, { capture: true });
        window.addEventListener('keydown', handleUserInteraction, { capture: true });

        return () => {
            window.removeEventListener('click', handleUserInteraction, { capture: true });
            window.removeEventListener('touchstart', handleUserInteraction, { capture: true });
            window.removeEventListener('keydown', handleUserInteraction, { capture: true });
        };
    }, []);

    const fcmKey = APP_TARGET === 'web' ? 'fcmToken' : `fcmToken_${APP_TARGET}`;
    const fcmRegKey = APP_TARGET === 'web' ? 'fcmTokenRegistrationKey' : `fcmTokenRegistrationKey_${APP_TARGET}`;
    const tempFcmKey = APP_TARGET === 'web' ? 'tempFcmToken' : `tempFcmToken_${APP_TARGET}`;

    // Save token to backend
    const saveTokenToBackend = async (newToken, authToken) => {
        if (!newToken || !authToken) return;

        // Scope saved-token cache by app target + user role + id so switching accounts on the same device re-registers ownership
        const tokenCacheKey = `${APP_TARGET}:${userRole || 'user'}:${user?._id || user?.id || ''}:${newToken}`;
        const alreadySaved = localStorage.getItem(fcmRegKey);
        if (alreadySaved === tokenCacheKey) {
            console.log('[FCM] Token unchanged for current user, skipping save.');
            return;
        }

        try {
            let appVersion = '1.0.3';
            if (isNativePlatform()) {
                try {
                    const { App: CapApp } = await import('@capacitor/app');
                    const info = await CapApp.getInfo();
                    if (info?.version) appVersion = info.version;
                } catch {}
            }
            const platformLabel = isNativePlatform()
                ? `Android (${APP_TARGET})`
                : (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile Web' : 'Desktop Web');
            const res = await NotificationService.saveToken({
                token: newToken,
                deviceId: getPersistentDeviceId(),
                platform: platformLabel,
                appVersion
            });
            if (res.data?.success) {
                localStorage.setItem(fcmKey, newToken);
                localStorage.setItem(fcmRegKey, tokenCacheKey);
                console.log('[FCM] Token saved to backend successfully.');
            }
        } catch (err) {
            console.error('[FCM] Failed to save token to backend:', err);
        }
    };

    const initFCMToken = async (authToken) => {
        if (isNativePlatform()) return;
        try {
            if (typeof Notification === 'undefined') return;
            const permission = Notification.permission;
            setNotificationPermission(permission);

            if (permission !== 'granted') return;

            const activeMessaging = messaging || (await getMessagingInstance());
            if (!activeMessaging) return;

            const currentToken = await getToken(activeMessaging, {
                vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY
            });

            if (currentToken) {
                setFcmToken(currentToken);
                if (authToken) {
                    await saveTokenToBackend(currentToken, authToken);
                } else {
                    // Anonymous support: cache locally until user logs in
                    localStorage.setItem(tempFcmKey, currentToken);
                }
            } else {
                console.warn('[FCM] No token available.');
            }
        } catch (err) {
            console.error('[FCM] Error generating token:', err);
        }
    };

    const requestPermission = async () => {
        try {
            const permission = await Notification.requestPermission();
            setNotificationPermission(permission);
            if (permission === 'granted') {
                await initFCMToken(token);
            }
        } catch (err) {
            console.error('[FCM] Permission request failed:', err);
        }
    };

    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;

        const handleSWMessage = (event) => {
            if (event.data && event.data.type === 'NAVIGATE') {
                if (event.data.updateType === 'app_update' || event.data.updateType === 'branding_update' || event.data.forceRefresh === 'true') {
                    console.log('[FCM Notification Click] App update trigger received from SW:', event.data);
                    window.dispatchEvent(new CustomEvent('appUpdateReceived', { detail: event.data }));
                    return;
                }

                if (event.data.url) {
                    const targetRoute = event.data.url;
                    const requiredRole = event.data.role;
                    const entityId = event.data.entityId;

                    setIsDeepLink?.(true);

                    const targetRouteWithEntity = targetRoute + (entityId ? (targetRoute.includes('?') ? '&' : '?') + 'entityId=' + entityId : '');

                    if (event.data.notificationId) {
                        NotificationService.markClicked(event.data.notificationId).catch(err => {
                            console.error('[FCM Context] Click event tracking failed:', err);
                        });
                    }

                    if (!isAuthenticated) {
                        setIntendedRoute?.(targetRouteWithEntity);
                        navigate('/login');
                        return;
                    }

                    if (requiredRole && requiredRole !== userRole && !(requiredRole === 'admin' && isAdmin)) {
                        if (userRole === 'admin' || isAdmin) navigate('/admin/dashboard');
                        else if (userRole === 'provider') navigate('/provider/dashboard');
                        else navigate('/customer/services');
                        return;
                    }

                    navigate(targetRouteWithEntity, { state: { fromNotification: true } });
                }
            } else if (event.data && event.data.type === 'PLAY_SOUND') {
                // SW sends PLAY_SOUND for background/closed-app notifications.
                // When the app is in the foreground, FCM onMessage + Socket already
                // play the sound — playing it again here causes duplicate ringtones.
                if (document.visibilityState === 'visible') {
                    console.log('[SW Message] PLAY_SOUND skipped — app is in foreground, FCM/Socket already handling it.');
                    return;
                }
                const { soundUrl, isBookingAlert, notificationId, referenceId, bookingId, entityId } = event.data;
                console.log('[SW Message] Play sound request received (background):', soundUrl);
                if (isBookingAlert) {
                    const swKey = notificationId || referenceId || bookingId || entityId;
                    const isSwDup = swKey ? isDuplicateNotification(swKey) : false;
                    if (!isSwDup) {
                        startBookingAlert(soundUrl, 60, true);
                    } else {
                        console.log('[SW Message] PLAY_SOUND booking alert suppressed — duplicate key:', swKey);
                    }
                } else {
                    playNormalNotificationSound(soundUrl);
                }
            }
        };

        navigator.serviceWorker.addEventListener('message', handleSWMessage);
        return () => navigator.serviceWorker.removeEventListener('message', handleSWMessage);
    }, [navigate]);

    useEffect(() => {
        if (isNativePlatform()) {
            initNativePushNotifications({
                onToken: (nativeToken) => {
                    setFcmToken(nativeToken);
                    setNotificationPermission('granted');
                    if (token) {
                        saveTokenToBackend(nativeToken, token);
                    } else {
                        localStorage.setItem(tempFcmKey, nativeToken);
                    }
                },
                onForegroundNotification: (notification) => {
                    const data = notification?.data || {};
                    if (data?.type === 'app_update' || data?.type === 'ota_update') {
                        window.dispatchEvent(new CustomEvent('appUpdateReceived', { detail: data }));
                        return;
                    }
                    const key = data.notificationId || data.referenceId || data.bookingId || notification?.id;
                    if (key && isDuplicateNotification(key)) return;
                    if (notification?.title || notification?.body) {
                        toast(notification.body || notification.title, 'info');
                    }
                },
                onNotificationAction: (data) => {
                    if (data?.type === 'app_update' || data?.type === 'ota_update') {
                        window.dispatchEvent(new CustomEvent('appUpdateReceived', { detail: data }));
                        return;
                    }
                    const rawTarget = data?.url || data?.route || data?.targetUrl;
                    if (!rawTarget) return;
                    const safeTarget = resolveSafeDeepLink(rawTarget, userRole || (APP_TARGET === 'provider' ? 'provider' : 'customer'));
                    setIsDeepLink?.(true);
                    if (!isAuthenticated) {
                        setIntendedRoute?.(safeTarget);
                        navigate('/login');
                        return;
                    }
                    navigate(safeTarget, { state: { fromNotification: true } });
                },
            });
            return;
        }

        if (typeof Notification === 'undefined') return;
        if (Notification.permission === 'granted') {
            initFCMToken(token);
        } else if (Notification.permission === 'default') {
            requestPermission();
        }
    }, [isAuthenticated, token]);

    // Attach anonymous token to user account post-login
    useEffect(() => {
        if (isAuthenticated && token) {
            const tempToken = localStorage.getItem(tempFcmKey) || fcmToken;
            if (tempToken) {
                saveTokenToBackend(tempToken, token);
                localStorage.removeItem(tempFcmKey);
            }
        }
    }, [isAuthenticated, token, fcmToken]);

    // Handle PWA cold start deep-linking from search parameters
    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const route = urlParams.get('route');
        const requiredRole = urlParams.get('role');
        const entityId = urlParams.get('entityId');
        const notificationId = urlParams.get('notificationId');

        if (route) {
            console.log('[FCM Cold Start] Routing query param detected:', route);
            // Clean up the URL search params so they do not persist
            window.history.replaceState({}, document.title, window.location.pathname);

            const targetRouteWithEntity = route + (entityId ? (route.includes('?') ? '&' : '?') + 'entityId=' + entityId : '');

            if (notificationId) {
                NotificationService.markClicked(notificationId).catch(err => {
                    console.error('[FCM Cold Start] Click event tracking failed:', err);
                });
            }

            if (!isAuthenticated) {
                setIntendedRoute?.(targetRouteWithEntity);
                navigate('/login');
            } else {
                if (requiredRole && requiredRole !== userRole && !(requiredRole === 'admin' && isAdmin)) {
                    if (userRole === 'admin' || isAdmin) navigate('/admin/dashboard');
                    else if (userRole === 'provider') navigate('/provider/dashboard');
                    else navigate('/customer/services');
                } else {
                    navigate(targetRouteWithEntity, { state: { fromNotification: true } });
                }
            }
        }
    }, [isAuthenticated, userRole, isAdmin]);

    useEffect(() => {
        // Web SDK onMessage is for browser/PWA only; Capacitor Android uses PushNotifications listeners
        if (!token || isNativePlatform()) return;

        let cancelled = false;
        let unsubscribe = () => {};

        const attachOnMessage = async () => {
            const activeMessaging = messaging || (await getMessagingInstance());
            if (!activeMessaging || cancelled) return;

            unsubscribe = onMessage(activeMessaging, (payload) => {
            console.log('[FCM] Foreground message received:', payload);

            const payloadData = payload.data || {};
            const payloadNotif = payload.notification || {};

            const notifKey = payload.messageId || payloadData.notificationId || payloadData.referenceId || payloadData.entityId || payloadData._id;
            const bookingKey = payloadData.referenceId || payloadData.entityId || payloadData.bookingId;
            const isDup = isDuplicateNotification(notifKey, bookingKey);

            const title = payloadNotif.title || payloadData.title || 'New Notification';
            const body = payloadNotif.body || payloadData.body || '';

            // Foreground App Update Interceptor
            if (payloadData.type === 'app_update') {
                console.log('[FCM Foreground Intercept] App update notification detected.');
                window.dispatchEvent(new CustomEvent('appUpdateReceived', {
                    detail: {
                        forceRefresh: payloadData.forceRefresh,
                        body: body,
                        releaseNotes: body
                    }
                }));
                return;
            }

            const targetRoute = payloadData.route || payloadData.url || '/';
            const requiredRole = payloadData.role;
            const entityId = payloadData.entityId;

            const handleNavigation = () => {
                setIsDeepLink?.(true);

                const targetRouteWithEntity = targetRoute + (entityId ? (targetRoute.includes('?') ? '&' : '?') + 'entityId=' + entityId : '');

                if (!isAuthenticated) {
                    setIntendedRoute?.(targetRouteWithEntity);
                    navigate('/login');
                    return;
                }

                if (requiredRole && requiredRole !== userRole && !(requiredRole === 'admin' && isAdmin)) {
                    if (userRole === 'admin' || isAdmin) navigate('/admin/dashboard');
                    else if (userRole === 'provider') navigate('/provider/dashboard');
                    else navigate('/customer/services');
                    return;
                }

                navigate(targetRouteWithEntity, { state: { fromNotification: true } });
            };

            // Role-based filtering: only show notifications intended for the current user's role
            if (requiredRole && requiredRole !== userRole && !(requiredRole === 'admin' && isAdmin)) {
                console.log(`[FCM] Ignoring notification for role ${requiredRole} (current user role: ${userRole})`);
                return;
            }

            if (payloadData.type === 'app_update' || payloadData.type === 'ota_update') {
                window.dispatchEvent(new CustomEvent('appUpdateReceived', { detail: payloadData }));
            }

            // If this is a duplicate FCM notification event, suppress repeating audio/vibrate/system popup
            if (!isDup) {
                // Handle dedicated provider booking alert sound/vibrate in foreground
                const isBookingAlert = payloadData.isBookingAlert === 'true';
                if (isBookingAlert) {
                    const soundUrl = payloadData.soundUrl || 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav';
                    const bookingAlertTone = true;
                    const bookingVibration = true;
                    const bookingAlertDuration = Number(payloadData.bookingAlertDuration || 60);
                    const bookingRepeatAlert = true;

                    if (bookingAlertTone && soundUrl) {
                        startBookingAlert(soundUrl, bookingAlertDuration, bookingRepeatAlert);
                    }

                    if (bookingVibration && 'vibrate' in navigator && hasUserInteractedRef.current) {
                        try {
                            navigator.vibrate([500, 200, 500, 200, 500]);
                        } catch (vErr) {
                            console.warn('[FCM Context] Vibrate blocked:', vErr.message);
                        }
                    }
                } else {
                    const soundUrl = payloadData.soundUrl || '/assets/sounds/notification.mp3';
                    playNormalNotificationSound(soundUrl);
                }

                if (Notification.permission === 'granted') {
                    const fgImage = payloadData.imageUrl || payloadData.image || payloadNotif.image || '';
                    const notif = new Notification(title, {
                        body: body,
                        icon: payloadData.icon || '/icon-192.png',
                        badge: payloadData.badge || '/icon-192.png',
                        ...(fgImage ? { image: fgImage } : {}),
                        tag: String(notifKey || bookingKey || payloadData.type || 'general'),
                        data: { url: targetRoute, role: requiredRole, entityId: entityId, notificationId: payloadData.notificationId || null }
                    });

                    notif.onclick = () => {
                        stopBookingAlert();
                        if (payloadData.notificationId) {
                            NotificationService.markClicked(payloadData.notificationId).catch(err => {
                                console.error('[FCM Foreground] Click event tracking failed:', err);
                            });
                        }
                        handleNavigation();
                        notif.close();
                    };
                }
            } else {
                console.log('[FCM] Duplicate notification sound/alert suppressed for key:', notifKey);
            }
        });
        };

        attachOnMessage();

        return () => {
            cancelled = true;
            unsubscribe();
            if (activeAudioRef.current) {
                try {
                    activeAudioRef.current.pause();
                } catch (e) {
                    console.error(e);
                }
            }
        };
    }, [isAuthenticated, token, userRole, isAdmin]);

    // Socket-based fallback — used for real-time notification updates.
    // Booking alert ringtone: only plays via socket when FCM token is NOT registered,
    // because FCM onMessage already handles it in the foreground when FCM is active.
    // Non-booking sounds (chat, payment) always play via socket as they are lightweight.
    useEffect(() => {
        if (!token) return;

        const socket = getSocket();
        if (!socket) return;

        const handleSocketNotification = (payload) => {
            console.log('[Socket] Notification received in context:', payload);

            const notifKey = payload._id || payload.referenceId || payload.entityId || payload.notificationId;
            if (isDuplicateNotification(notifKey, payload._id, payload.referenceId)) {
                console.log('[Socket] Duplicate notification suppressed:', notifKey);
                return;
            }

            if (payload.isBookingAlert) {
                // If FCM is active, FCM onMessage already fired the ringtone — skip here.
                if (fcmToken) {
                    console.log('[Socket] Booking alert skipped — FCM is active and already handles audio.');
                    return;
                }
                // FCM not available (no permission / token) — socket is the only audio channel.
                const soundUrl = payload.soundUrl || 'https://assets.mixkit.co/active_storage/sfx/2568/2568-84.wav';
                const bookingAlertDuration = Number(payload.bookingAlertDuration || 60);
                startBookingAlert(soundUrl, bookingAlertDuration, true);

                if ('vibrate' in navigator && hasUserInteractedRef.current) {
                    try { navigator.vibrate([500, 200, 500, 200, 500]); } catch (e) { /* blocked */ }
                }
                toast.info(payload.message || payload.title || 'New Booking Request', { title: payload.title || 'New Alert' });
            } else {
                // Non-booking notifications (chat, payment, etc.) — always play via socket.
                const soundUrl = payload.soundUrl || '/assets/sounds/notification.mp3';
                playNormalNotificationSound(soundUrl);

                const notifTitle = payload.title || 'Notification';
                const notifBody = payload.message || payload.body || payload.title || '';
                const type = (payload.type || '').toLowerCase();

                if (type === 'error' || type === 'danger') {
                    toast.error(notifBody, { title: notifTitle });
                } else if (type === 'warning') {
                    toast.warning(notifBody, { title: notifTitle });
                } else if (type === 'success') {
                    toast.success(notifBody, { title: notifTitle });
                } else {
                    toast.info(notifBody, { title: notifTitle });
                }
            }
        };

        socket.on('new_notification', handleSocketNotification);
        return () => {
            socket.off('new_notification', handleSocketNotification);
        };
    }, [token, fcmToken]);

    const contextValue = {
        fcmToken,
        notificationPermission,
        requestPermission,
        initFCMToken,
        stopBookingAlert,
        isAlertRinging,
        showSuccess: (msg, opts) => toast.success(msg, opts),
        showError: (msg, opts) => toast.error(msg, opts),
        showWarning: (msg, opts) => toast.warning(msg, opts),
        showInfo: (msg, opts) => toast.info(msg, opts),
        showLoading: (msg, opts) => toast.loading(msg, opts),
        dismissToast: (id) => toast.dismiss(id),
        updateToast: (id, opts) => toast.update(id, opts),
        toast
    };

    return (
        <NotificationContext.Provider value={contextValue}>
            {children}
            <ToastContainer position="top-right" />
        </NotificationContext.Provider>
    );
};

export const useNotification = () => useContext(NotificationContext);

export default NotificationProvider;
