import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../context/auth';
import { useSocket } from '../socket/SocketContext';
import { useNavigate } from 'react-router-dom';
import {
    Bell, X, CheckCheck, BookOpen, CreditCard, AlertCircle,
    ShieldCheck, Wallet, MessageSquare, RefreshCw, Download, Wrench
} from 'lucide-react';
import resolveSafeDeepLink from '../utils/deepLink';
import * as NotificationService from '../services/NotificationService';

const PAGE_SIZE = 10;

const NotificationBell = () => {
    const { token, role } = useAuth();
    const { subscribeEvent, onSyncRequired } = useSocket();
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const [filter, setFilter] = useState('all'); // 'all' | 'unread'
    const [page, setPage] = useState(1);
    const [hasNextPage, setHasNextPage] = useState(false);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);
    const dropdownRef = useRef(null);

    const fetchNotifications = useCallback(async ({ nextPage = 1, append = false, activeFilter = filter } = {}) => {
        if (!token) return;
        try {
            if (append) {
                setLoadingMore(true);
            } else {
                setLoading(true);
            }
            setError(null);

            const res = await NotificationService.getNotifications({
                page: nextPage,
                limit: PAGE_SIZE,
                ...(activeFilter === 'unread' ? { unreadOnly: 'true' } : {}),
            });

            if (res.data?.success) {
                const incoming = Array.isArray(res.data.data) ? res.data.data : [];
                setNotifications((prev) => {
                    if (!append) return incoming;
                    const existingIds = new Set(prev.map((item) => item._id));
                    return [...prev, ...incoming.filter((item) => !existingIds.has(item._id))];
                });
                setUnreadCount(Number(res.data.unreadCount || 0));
                setPage(nextPage);
                setHasNextPage(Boolean(res.data.pagination?.hasNextPage));
            }
        } catch (err) {
            console.error('Failed to fetch notifications:', err);
            if (!append) {
                setError('Could not load notifications.');
            }
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [token, filter]);

    // Initial fetch & real-time notification sync
    useEffect(() => {
        fetchNotifications({ nextPage: 1, append: false, activeFilter: filter });

        const unsubNew = subscribeEvent('new_notification', (notification) => {
            if (!notification) return;
            setNotifications((prev) => {
                if (notification._id && prev.some((item) => item._id === notification._id)) {
                    return prev;
                }
                return [notification, ...prev];
            });
            setUnreadCount((c) => c + 1);
        });

        const unsubSync = onSyncRequired(() => {
            fetchNotifications({ nextPage: 1, append: false, activeFilter: filter });
        });

        return () => {
            unsubNew();
            unsubSync();
        };
    }, [fetchNotifications, subscribeEvent, onSyncRequired, filter]);

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleFilterChange = (nextFilter) => {
        if (nextFilter === filter) return;
        setFilter(nextFilter);
        fetchNotifications({ nextPage: 1, append: false, activeFilter: nextFilter });
    };

    const markRead = async (id) => {
        try {
            await NotificationService.markRead(id);
            setNotifications((prev) => {
                const updated = prev.map((n) => (n._id === id ? { ...n, isRead: true } : n));
                return filter === 'unread' ? updated.filter((n) => !n.isRead) : updated;
            });
            setUnreadCount((c) => Math.max(0, c - 1));
        } catch (err) {
            console.error(err);
        }
    };

    const markAllRead = async () => {
        try {
            await NotificationService.markAllRead();
            setNotifications((prev) => (filter === 'unread' ? [] : prev.map((n) => ({ ...n, isRead: true }))));
            setUnreadCount(0);
        } catch (err) {
            console.error(err);
        }
    };

    const getIcon = (type) => {
        const cls = 'w-4 h-4';
        switch (type) {
            case 'booking': return <BookOpen className={`${cls} text-blue-500`} />;
            case 'payment':
            case 'commission':
            case 'earningreleased': return <CreditCard className={`${cls} text-emerald-500`} />;
            case 'withdrawal':
            case 'payout': return <CreditCard className={`${cls} text-purple-500`} />;
            case 'wallet':
            case 'refund': return <Wallet className={`${cls} text-indigo-500`} />;
            case 'complaint': return <ShieldCheck className={`${cls} text-orange-500`} />;
            case 'dispute_raised':
            case 'rejected': return <ShieldCheck className={`${cls} text-red-500`} />;
            case 'payouthold':
            case 'payout_held': return <AlertCircle className={`${cls} text-amber-500`} />;
            case 'chat_message': return <MessageSquare className={`${cls} text-teal-500`} />;
            case 'app_update':
            case 'ota_update': return <Download className={`${cls} text-primary`} />;
            case 'maintenance': return <Wrench className={`${cls} text-amber-600`} />;
            default: return <AlertCircle className={`${cls} text-gray-500`} />;
        }
    };

    const timeAgo = (dateStr) => {
        const diff = Date.now() - new Date(dateStr).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'Just now';
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        return `${Math.floor(hrs / 24)}d ago`;
    };

    const formatTimestamp = (dateStr) => {
        try {
            return new Date(dateStr).toLocaleString([], {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return '';
        }
    };

    return (
        <div className="relative overflow-visible z-[9999]" ref={dropdownRef}>
            {isOpen && (
                <div
                    className="fixed inset-0 z-40 sm:hidden bg-black/20"
                    onClick={() => setIsOpen(false)}
                />
            )}

            {/* Bell Button */}
            <button
                type="button"
                onClick={() => {
                    const opening = !isOpen;
                    setIsOpen(opening);
                    if (opening) {
                        fetchNotifications({ nextPage: 1, append: false, activeFilter: filter });
                    }
                }}
                className="relative p-2 rounded-lg hover:bg-gray-100 transition-colors focus:outline-none"
                aria-label="Notifications"
            >
                <Bell className="w-5 h-5 text-gray-600" />
                {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center font-bold leading-none">
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className="fixed sm:absolute top-[calc(env(safe-area-inset-top,0px)+68px)] sm:top-full left-1/2 sm:left-auto sm:right-0 -translate-x-1/2 sm:translate-x-0 mt-2 w-[94vw] sm:w-96 max-h-[calc(78vh-env(safe-area-inset-bottom,0px))] bg-white rounded-2xl shadow-2xl border border-gray-200 z-[9999] overflow-hidden flex flex-col">
                    {/* Header */}
                    <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 space-y-2">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <h3 className="font-semibold text-gray-800 text-sm">Notifications</h3>
                                {unreadCount > 0 && (
                                    <span className="text-[11px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                        {unreadCount} unread
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                {unreadCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={markAllRead}
                                        className="text-xs font-medium text-primary hover:text-teal-700 flex items-center gap-1"
                                    >
                                        <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                                    </button>
                                )}
                                <button type="button" onClick={() => setIsOpen(false)} className="p-1 hover:bg-gray-200 rounded-lg" aria-label="Close notifications">
                                    <X className="w-3.5 h-3.5 text-gray-500" />
                                </button>
                            </div>
                        </div>

                        {/* All / Unread Filter Tabs */}
                        <div className="flex items-center gap-1.5">
                            {[
                                { id: 'all', label: 'All' },
                                { id: 'unread', label: 'Unread' },
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => handleFilterChange(tab.id)}
                                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                        filter === tab.id
                                            ? 'bg-primary text-white shadow-xs'
                                            : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* List */}
                    <div className="overflow-y-auto flex-1 max-h-[55vh] sm:max-h-96">
                        {loading ? (
                            <div className="p-6 space-y-3">
                                {[1, 2, 3].map((i) => (
                                    <div key={i} className="animate-pulse flex items-start gap-3">
                                        <div className="w-8 h-8 rounded-full bg-gray-200 shrink-0" />
                                        <div className="flex-1 space-y-1.5">
                                            <div className="h-3 bg-gray-200 rounded w-3/4" />
                                            <div className="h-2.5 bg-gray-100 rounded w-full" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : error ? (
                            <div className="p-6 text-center space-y-2">
                                <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
                                <p className="text-xs text-gray-600">{error}</p>
                                <button
                                    type="button"
                                    onClick={() => fetchNotifications({ nextPage: 1, append: false, activeFilter: filter })}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-hover"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                                </button>
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="p-8 text-center">
                                <Bell className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                                <p className="text-sm font-medium text-gray-500">
                                    {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
                                </p>
                            </div>
                        ) : (
                            notifications.map((n) => (
                                <div
                                    key={n._id}
                                    onClick={async () => {
                                        if (!n.isRead) markRead(n._id);
                                        NotificationService.markClicked(n._id).catch(() => {});

                                        if (n.url && n.url !== '/' && !n.url.startsWith('/messages')) {
                                            const safeUrl = resolveSafeDeepLink(n.url, role);
                                            navigate(safeUrl);
                                            setIsOpen(false);
                                        }
                                    }}
                                    className={`px-4 py-3 border-b border-gray-50 cursor-pointer hover:bg-gray-50 transition-colors ${!n.isRead ? 'bg-blue-50/40' : ''}`}
                                >
                                    <div className="flex items-start gap-3">
                                        <div className="mt-0.5 flex-shrink-0 p-1.5 bg-gray-100 rounded-full">
                                            {getIcon(n.type)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-1">
                                                <p className={`text-sm font-medium truncate ${!n.isRead ? 'text-gray-900' : 'text-gray-700'}`}>
                                                    {n.title === 'chat_message' ? 'New Message' : n.title}
                                                </p>
                                                {!n.isRead && (
                                                    <span className="w-2 h-2 bg-blue-500 rounded-full flex-shrink-0" />
                                                )}
                                            </div>
                                            <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                                            {n.imageUrl && (
                                                <img
                                                    src={n.imageUrl}
                                                    alt={n.title || 'Notification'}
                                                    loading="lazy"
                                                    className="mt-1.5 w-full h-24 object-cover rounded-lg border border-gray-100"
                                                />
                                            )}
                                            {n.ctaText && (
                                                <span className="inline-block mt-1.5 text-[10px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                                                    {n.ctaText}
                                                </span>
                                            )}
                                            <p className="text-[11px] text-gray-400 mt-1" title={formatTimestamp(n.createdAt)}>
                                                {timeAgo(n.createdAt)} • {formatTimestamp(n.createdAt)}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {/* Footer: Load More / Refresh */}
                    {(hasNextPage || notifications.length > 0) && (
                        <div className="px-4 py-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between gap-2">
                            {hasNextPage ? (
                                <button
                                    type="button"
                                    disabled={loadingMore}
                                    onClick={() => fetchNotifications({ nextPage: page + 1, append: true, activeFilter: filter })}
                                    className="text-xs font-semibold text-primary hover:text-teal-700 disabled:opacity-50"
                                >
                                    {loadingMore ? 'Loading...' : 'Load More'}
                                </button>
                            ) : (
                                <span className="text-[11px] text-gray-400">End of history</span>
                            )}
                            <button
                                type="button"
                                onClick={() => fetchNotifications({ nextPage: 1, append: false, activeFilter: filter })}
                                className="text-xs text-gray-500 hover:text-primary flex items-center gap-1"
                            >
                                <RefreshCw className="w-3 h-3" /> Refresh
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default NotificationBell;
