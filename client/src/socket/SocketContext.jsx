import React, { createContext, useContext, useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { App as CapApp } from '@capacitor/app';
import { useAuth } from '../context/auth';
import { connectSocket, disconnectSocket } from './socket';
import { isNativePlatform } from '../config/appTarget';

const SocketContext = createContext(null);

const MAX_PROCESSED_EVENT_IDS = 200;

export const SocketProvider = ({ children }) => {
  const { token, user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers] = useState([]);
  const [lastSyncAt, setLastSyncAt] = useState(null);

  const syncListenersRef = useRef(new Set());
  const processedEventIdsRef = useRef(new Set());
  const lastBackgroundAtRef = useRef(0);

  const notifySyncListeners = useCallback((reason = 'reconnect') => {
    setLastSyncAt(Date.now());
    syncListenersRef.current.forEach((cb) => {
      try {
        cb(reason);
      } catch (err) {
        console.error('Error in socket sync listener:', err);
      }
    });
  }, []);

  /**
   * Register a callback invoked when the socket reconnects or the tab returns from background.
   * Returns an unsubscribe function.
   */
  const onSyncRequired = useCallback((callback) => {
    if (typeof callback !== 'function') return () => {};
    syncListenersRef.current.add(callback);
    return () => {
      syncListenersRef.current.delete(callback);
    };
  }, []);

  /**
   * Subscribe to a socket event with automatic eventId deduplication and clean unmount cleanup.
   */
  const subscribeEvent = useCallback(
    (eventName, handler) => {
      if (!socket || !eventName || typeof handler !== 'function') return () => {};

      const wrappedHandler = (payload) => {
        const eventId = payload?.eventId;
        if (eventId) {
          if (processedEventIdsRef.current.has(eventId)) {
            return; // Deduplicate identical event delivery
          }
          processedEventIdsRef.current.add(eventId);
          if (processedEventIdsRef.current.size > MAX_PROCESSED_EVENT_IDS) {
            const firstKey = processedEventIdsRef.current.values().next().value;
            processedEventIdsRef.current.delete(firstKey);
          }
        }
        handler(payload);
      };

      socket.on(eventName, wrappedHandler);
      return () => {
        socket.off(eventName, wrappedHandler);
      };
    },
    [socket]
  );

  const userId = user?._id || null;

  // Manage authenticated singleton socket connection
  useEffect(() => {
    if (token && userId) {
      const s = connectSocket(token);
      setSocket(s);

      let hadDisconnected = false;

      const handleConnect = () => {
        setIsConnected(true);
        if (hadDisconnected) {
          hadDisconnected = false;
          notifySyncListeners('reconnect');
        }
      };

      const handleDisconnect = () => {
        setIsConnected(false);
        hadDisconnected = true;
      };

      const handleConnectError = (err) => {
        console.warn('Socket connection error:', err.message);
      };

      s.on('connect', handleConnect);
      s.on('disconnect', handleDisconnect);
      s.on('connect_error', handleConnectError);

      if (s.connected) {
        setIsConnected(true);
      }

      return () => {
        s.off('connect', handleConnect);
        s.off('disconnect', handleDisconnect);
        s.off('connect_error', handleConnectError);
      };
    }

    disconnectSocket();
    setSocket(null);
    setIsConnected(false);
    processedEventIdsRef.current.clear();
  }, [token, userId, notifySyncListeners]);

  // Tab visibility & network recovery synchronization
  useEffect(() => {
    if (!token || !userId) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastBackgroundAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const awayMs = Date.now() - (lastBackgroundAtRef.current || 0);
        const s = connectSocket(token);
        if (s && awayMs > 15000) {
          notifySyncListeners('visibility');
        }
      }
    };

    const handleOnline = () => {
      connectSocket(token);
      notifySyncListeners('online');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    let capStateHandle = null;
    if (isNativePlatform()) {
      capStateHandle = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          lastBackgroundAtRef.current = Date.now();
        } else {
          const awayMs = Date.now() - (lastBackgroundAtRef.current || 0);
          connectSocket(token);
          if (awayMs > 5000) {
            notifySyncListeners('resume');
          }
        }
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      if (capStateHandle) {
        capStateHandle.then((h) => h.remove()).catch(() => {});
      }
    };
  }, [token, user, notifySyncListeners]);

  useEffect(() => {
    return () => {
      disconnectSocket();
    };
  }, []);

  const value = useMemo(
    () => ({
      socket,
      isConnected,
      onlineUsers,
      lastSyncAt,
      onSyncRequired,
      subscribeEvent,
    }),
    [socket, isConnected, onlineUsers, lastSyncAt, onSyncRequired, subscribeEvent]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
};
