import React, { useState, useEffect, lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/auth';
import * as NotificationService from '../../../services/NotificationService';
import {
    FiBell, FiSend, FiLink, FiCheckCircle, FiAlertCircle,
    FiLoader, FiMessageSquare, FiTarget, FiClock, FiSmile, FiImage, FiUploadCloud,
    FiMail, FiSmartphone, FiFileText
} from 'react-icons/fi';
const EmojiPicker = lazy(() => import('emoji-picker-react'));

import { toast } from '../../../components/ui/Toast';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import Button from '../../../components/ui/Button';
import * as ZoneService from '../../../services/ZoneService';
import HierarchicalZoneSelector from '../../../components/HierarchicalZoneSelector';

const AUDIENCE_OPTIONS = [
    { value: 'all', label: 'All Users', desc: 'Customers + Providers', icon: '👥' },
    { value: 'customer', label: 'Customers', desc: 'Registered customers', icon: '🛒' },
    { value: 'provider', label: 'Providers', desc: 'Service providers', icon: '🔧' },
];

const CHANNEL_OPTIONS = [
    { value: 'in_app', label: 'In-App', icon: FiBell },
    { value: 'push', label: 'Push (FCM)', icon: FiSmartphone },
    { value: 'email', label: 'Email', icon: FiMail },
    { value: 'sms', label: 'SMS (DLT)', icon: FiMessageSquare },
];

const QUICK_LINKS = [
    { label: 'Home', url: '/' },
    { label: 'Services', url: '/customer/services' },
    { label: 'Bookings', url: '/customer/bookings' },
    { label: 'Offers / Subscriptions', url: '/customer/subscription' },
    { label: 'Providers', url: '/provider/dashboard' },
];

const APPROVED_VARS = ['{{name}}', '{{city}}', '{{companyName}}'];

const isSafeCampaignPath = (rawUrl) => {
    if (!rawUrl || !rawUrl.trim()) return true;
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('//') || trimmed.includes('\\')) return false;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) return false;
    return trimmed.startsWith('/');
};

const ComposeNotification = () => {
    useAuth();
    const location = useLocation();

    const [form, setForm] = useState({
        campaignName: '',
        channels: ['in_app', 'push'],
        audience: 'all',
        providerStatus: 'all',
        city: '',
        minBookings: 0,
        title: '',
        body: '',
        emailSubject: '',
        smsTemplateId: '',
        smsSenderId: '',
        url: '/',
        scheduledTime: '',
        targetZones: [],
        priority: 'normal',
        ctaText: '',
        imageUrl: ''
    });

    const [broadcastScope, setBroadcastScope] = useState('global');
    const [zones, setZones] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [isScheduled, setIsScheduled] = useState(false);
    const [status, setStatus] = useState(null);
    const [result, setResult] = useState(null);
    const [message, setMessage] = useState('');
    const [showPicker, setShowPicker] = useState(null);
    const [logoLoaded, setLogoLoaded] = useState(false);
    const [audienceEstimate, setAudienceEstimate] = useState(null);
    const [estimating, setEstimating] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [testRecipient, setTestRecipient] = useState({ email: '', phone: '' });
    const [sendingTest, setSendingTest] = useState(false);

    // Pre-fill when duplicating from BroadcastHistory
    useEffect(() => {
        const preset = location.state?.preset;
        if (preset) {
            setForm(prev => ({
                ...prev,
                campaignName: preset.campaignName ? `${preset.campaignName} (Copy)` : '',
                channels: Array.isArray(preset.channels) && preset.channels.length > 0 ? preset.channels : prev.channels,
                audience: preset.audience || 'all',
                title: preset.title || '',
                body: preset.body || '',
                url: preset.url || '/',
                priority: preset.priority || 'normal',
                targetZones: preset.targetZones || [],
                ctaText: preset.ctaText || '',
                imageUrl: preset.imageUrl || ''
            }));
            if (preset.targetZones?.length > 0) {
                setBroadcastScope('zone_specific');
            }
        }
    }, [location.state]);

    const handleImageFileUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            toast.error('Image size must be less than 5MB');
            return;
        }

        const formData = new FormData();
        formData.append('image', file);

        setUploadingImage(true);
        try {
            const res = await NotificationService.uploadNotificationImage(formData);
            if (res.data?.success && res.data?.url) {
                setForm(prev => ({ ...prev, imageUrl: res.data.url }));
                toast.success('Image uploaded successfully!');
            } else {
                toast.error(res.data?.message || 'Upload failed');
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Upload failed');
        } finally {
            setUploadingImage(false);
        }
    };

    const fetchZones = async () => {
        try {
            const res = await ZoneService.getAllZones({ limit: 1000, status: 'active' });
            if (res.data?.success) {
                setZones(res.data.data || []);
            }
        } catch (error) {
            console.error('Error fetching zones:', error);
        }
    };

    useEffect(() => {
        fetchZones();
        NotificationService.getTemplates()
            .then(res => {
                if (res.data?.success) {
                    setTemplates(res.data.data || []);
                }
            })
            .catch(() => {});
    }, []);

    // Calculate Estimated Recipients dynamically from backend consent & segmentation
    useEffect(() => {
        const calculateRecipients = async () => {
            setEstimating(true);
            try {
                const res = await NotificationService.estimateBroadcastAudience({
                    audience: form.audience,
                    city: form.city || undefined,
                    targetZones: form.targetZones,
                    providerStatus: form.audience === 'provider' ? form.providerStatus : 'all',
                    minBookings: Number(form.minBookings) || 0
                });
                if (res.data?.success) {
                    setAudienceEstimate(res.data.data);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setEstimating(false);
            }
        };

        const timeout = setTimeout(calculateRecipients, 400);
        return () => clearTimeout(timeout);
    }, [form.audience, form.providerStatus, form.city, form.minBookings, form.targetZones]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };

    const handleEmojiClick = (emojiObj) => {
        if (showPicker === 'title') {
            setForm(prev => ({ ...prev, title: prev.title + emojiObj.emoji }));
        } else if (showPicker === 'body') {
            setForm(prev => ({ ...prev, body: prev.body + emojiObj.emoji }));
        }
        setShowPicker(null);
    };

    const toggleChannel = (channel) => {
        const exists = form.channels.includes(channel);
        if (exists && form.channels.length === 1) {
            toast.warning('Select at least one delivery channel.');
            return;
        }
        setForm(prev => {
            const prevExists = prev.channels.includes(channel);
            if (prevExists && prev.channels.length === 1) {
                return prev;
            }
            return {
                ...prev,
                channels: prevExists ? prev.channels.filter(c => c !== channel) : [...prev.channels, channel]
            };
        });
    };

    const handleTemplateSelect = (e) => {
        const tplId = e.target.value;
        const tpl = templates.find(t => t._id === tplId || t.eventId === tplId);
        if (!tpl) return;
        setForm(prev => ({
            ...prev,
            title: tpl.title || prev.title,
            body: tpl.message || prev.body,
            ctaText: tpl.ctaText || prev.ctaText,
            url: tpl.ctaUrl || prev.url
        }));
        toast.info(`Loaded template "${tpl.eventId}"`);
    };

    const handleSendTest = async () => {
        if (!form.title.trim() || !form.body.trim()) {
            toast.error('Enter title and message before sending a test.');
            return;
        }
        if (form.channels.includes('email')) {
            const email = testRecipient.email.trim();
            if (!email) {
                toast.error('Enter a test email address.');
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                toast.error('Enter a valid test email address.');
                return;
            }
        }
        if (form.channels.includes('sms') && !testRecipient.phone.trim()) {
            toast.error('Enter a test phone number.');
            return;
        }
        setSendingTest(true);
        try {
            const res = await NotificationService.sendTestBroadcast({
                channels: form.channels,
                title: form.title.trim(),
                body: form.body.trim(),
                emailSubject: form.emailSubject.trim() || undefined,
                ctaText: form.ctaText.trim() || undefined,
                imageUrl: form.imageUrl || undefined,
                url: form.url.trim() || '/',
                testEmail: form.channels.includes('email') ? testRecipient.email.trim() : undefined,
                testPhone: form.channels.includes('sms') ? testRecipient.phone.trim() : undefined,
                smsTemplateId: form.smsTemplateId.trim() || undefined,
                smsSenderId: form.smsSenderId.trim() || undefined
            });
            if (res.data?.success) {
                toast.success('Test delivery processed. Check your test inbox/device.');
            } else {
                toast.error(res.data?.message || 'Test delivery failed');
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Test delivery failed');
        } finally {
            setSendingTest(false);
        }
    };

    const validateBeforeSubmit = () => {
        if (!form.title.trim() || !form.body.trim()) {
            setStatus('error');
            setMessage('Title and message are required.');
            toast.error('Title and message are required.');
            return false;
        }
        if (!isSafeCampaignPath(form.url)) {
            setStatus('error');
            setMessage('CTA URL must be a safe internal app route (e.g. /customer/services). External redirects are blocked.');
            toast.error('Invalid deep-link URL.');
            return false;
        }
        return true;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!validateBeforeSubmit()) return;
        setConfirmOpen(true);
    };

    const executeBroadcast = async () => {
        setConfirmOpen(false);
        setStatus('loading');
        setResult(null);

        try {
            const res = await NotificationService.sendBroadcast({
                campaignName: form.campaignName.trim() || undefined,
                channels: form.channels,
                audience: form.audience,
                providerStatus: form.audience === 'provider' ? form.providerStatus : 'all',
                city: form.city.trim() || undefined,
                minBookings: Number(form.minBookings) || 0,
                title: form.title.trim(),
                body: form.body.trim(),
                emailSubject: form.channels.includes('email') && form.emailSubject.trim() ? form.emailSubject.trim() : undefined,
                smsTemplateId: form.channels.includes('sms') && form.smsTemplateId.trim() ? form.smsTemplateId.trim() : undefined,
                smsSenderId: form.channels.includes('sms') && form.smsSenderId.trim() ? form.smsSenderId.trim() : undefined,
                url: form.url.trim() || '/',
                type: 'broadcast',
                scheduledTime: isScheduled && form.scheduledTime ? form.scheduledTime : null,
                sendNow: !isScheduled,
                targetZones: form.targetZones,
                ctaText: form.ctaText.trim() || undefined,
                imageUrl: form.imageUrl || undefined
            });

            const data = res.data;

            if (data.success) {
                setStatus('success');
                setMessage(data.message || 'Campaign processed successfully!');
                toast.success(data.message || 'Campaign processed!');
                setResult(data.data);
                resetForm();
            } else {
                setStatus('error');
                setMessage(data.message || 'Campaign dispatch failed.');
                toast.error(data.message);
                setResult(data.data || null);
            }
        } catch (err) {
            console.error('[ComposeNotification] Error:', err);
            setStatus('error');
            setMessage(err.response?.data?.message || 'Network error. Please try again.');
            toast.error(err.response?.data?.message || 'Failed to send campaign');
        }
    };

    const handleSaveDraft = () => {
        localStorage.setItem('notif_draft', JSON.stringify({ form, isScheduled, broadcastScope }));
        toast.info('Draft saved locally!');
    };

    const handleLoadDraft = () => {
        const draft = localStorage.getItem('notif_draft');
        if (draft) {
            const parsed = JSON.parse(draft);
            setForm(parsed.form);
            setIsScheduled(parsed.isScheduled);
            setBroadcastScope(parsed.broadcastScope);
            toast.success('Draft loaded!');
        } else {
            toast.warning('No draft found.');
        }
    };

    const resetForm = () => {
        setBroadcastScope('global');
        setForm({
            campaignName: '',
            channels: ['in_app', 'push'],
            audience: 'all',
            providerStatus: 'all',
            city: '',
            minBookings: 0,
            title: '',
            body: '',
            emailSubject: '',
            smsTemplateId: '',
            smsSenderId: '',
            url: '/',
            scheduledTime: '',
            targetZones: [],
            priority: 'normal',
            ctaText: '',
            imageUrl: ''
        });
        setIsScheduled(false);
        setStatus(null);
        setResult(null);
        setMessage('');
        setShowPicker(null);
    };

    return (
        <div className="min-h-screen bg-gray-50 p-4 md:p-6 font-inter">
            {/* Page Header */}
            <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <FiSend className="text-primary" /> Compose Notification
                    </h1>
                    <p className="text-gray-600 mt-1 text-sm">Create, target, schedule and manually dispatch broadcast notifications.</p>
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={handleLoadDraft}
                        className="bg-surface border border-gray-300 text-gray-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-all"
                    >
                        Load Draft
                    </button>
                    <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="bg-surface border border-gray-355 text-gray-850 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-all shadow-sm"
                    >
                        Save Draft
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
                {/* Left Column: Form */}
                <div className="lg:col-span-2 space-y-6">
                    <form onSubmit={handleSubmit} className="bg-surface rounded-2xl shadow-sm border border-gray-200 p-5 md:p-6 space-y-6">
                        {/* Title & Type */}
                        <div>
                            <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100 flex items-center gap-2">
                                <FiBell className="text-primary" /> Campaign & Channel Setup
                            </h2>
                        </div>

                        {/* Campaign Name & Template Loader */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                                    Campaign Name (Optional)
                                </label>
                                <input
                                    type="text"
                                    name="campaignName"
                                    value={form.campaignName}
                                    onChange={handleChange}
                                    placeholder="e.g. Monsoon AC Service Promo"
                                    maxLength={120}
                                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                    <FiFileText className="text-primary" /> Load Reusable Template
                                </label>
                                <select
                                    onChange={handleTemplateSelect}
                                    defaultValue=""
                                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                >
                                    <option value="">-- Select a template (optional) --</option>
                                    {templates.map(t => (
                                        <option key={t._id || t.eventId} value={t._id || t.eventId}>
                                            {t.eventId} — {t.title}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Delivery Channels */}
                        <div>
                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                                Delivery Channels *
                            </label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {CHANNEL_OPTIONS.map(ch => {
                                    const Icon = ch.icon;
                                    const active = form.channels.includes(ch.value);
                                    return (
                                        <button
                                            key={ch.value}
                                            type="button"
                                            onClick={() => toggleChannel(ch.value)}
                                            className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${active
                                                ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30'
                                                : 'border-gray-200 bg-surface text-gray-600 hover:bg-gray-50'
                                                }`}
                                        >
                                            <Icon size={14} />
                                            <span>{ch.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Channel-specific conditional fields */}
                        {form.channels.includes('email') && (
                            <div className="p-3.5 bg-blue-50/50 border border-blue-200/70 rounded-xl space-y-2">
                                <label className="block text-xs font-bold text-blue-900 uppercase tracking-wider">
                                    Email Subject Line (defaults to Title if blank)
                                </label>
                                <input
                                    type="text"
                                    name="emailSubject"
                                    value={form.emailSubject}
                                    onChange={handleChange}
                                    placeholder="e.g. Save 20% on AC Servicing this weekend"
                                    maxLength={200}
                                    className="w-full px-3.5 py-2.5 border border-blue-200 rounded-lg text-sm bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                />
                                <p className="text-[11px] text-blue-700">Includes automatic unsubscribe footer &amp; excludes unsubscribed users.</p>
                            </div>
                        )}

                        {form.channels.includes('sms') && (
                            <div className="p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-3">
                                <div className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                                    SMS TRAI / DLT Compliance Fields
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <input
                                        type="text"
                                        name="smsTemplateId"
                                        value={form.smsTemplateId}
                                        onChange={handleChange}
                                        placeholder="DLT Template ID (e.g. 110716...)"
                                        className="w-full px-3.5 py-2.5 border border-amber-200 rounded-lg text-sm bg-surface"
                                    />
                                    <input
                                        type="text"
                                        name="smsSenderId"
                                        value={form.smsSenderId}
                                        onChange={handleChange}
                                        placeholder="Approved Sender Header (e.g. RAJELC)"
                                        maxLength={20}
                                        className="w-full px-3.5 py-2.5 border border-amber-200 rounded-lg text-sm bg-surface"
                                    />
                                </div>
                                <p className="text-[11px] text-amber-800">Promotional SMS only dispatches to recipients with explicit SMS marketing opt-in.</p>
                            </div>
                        )}

                        {/* Audience Selection */}
                        <div>
                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <FiTarget className="text-primary" /> Target Audience *
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {AUDIENCE_OPTIONS.map(opt => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setForm(prev => ({ ...prev, audience: opt.value }))}
                                        className={`py-2.5 px-3 rounded-xl border text-left transition-all duration-200 flex items-center gap-2.5 ${form.audience === opt.value
                                            ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/30'
                                            : 'border-gray-200 bg-surface text-gray-700 hover:bg-gray-50'
                                            }`}
                                    >
                                        <span className="text-lg shrink-0">{opt.icon}</span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between">
                                                <span className="font-bold text-xs truncate">{opt.label}</span>
                                                {form.audience === opt.value && <FiCheckCircle size={14} className="text-primary shrink-0 ml-1" />}
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>

                            {form.audience === 'provider' && (
                                <div className="mt-3 p-3 bg-emerald-50/50 rounded-xl border border-emerald-200/60 animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="shrink-0">
                                        <span className="text-xs font-bold text-emerald-900 block">Filter Provider Status</span>
                                        <span className="text-[10px] text-emerald-700 font-medium">Target specific provider groups</span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
                                        {[
                                            { value: 'all', label: 'All Providers', icon: '👥' },
                                            { value: 'approved', label: 'Approved', icon: '✅' },
                                            { value: 'pending', label: 'Pending', icon: '⏳' }
                                        ].map(opt => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setForm(prev => ({ ...prev, providerStatus: opt.value }))}
                                                className={`py-1.5 px-3 text-xs font-bold rounded-lg border flex items-center justify-center gap-1.5 transition-all ${
                                                    form.providerStatus === opt.value
                                                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                                        : 'bg-surface text-gray-700 border-gray-200 hover:bg-gray-50'
                                                }`}
                                            >
                                                <span className="text-xs">{opt.icon}</span>
                                                <span>{opt.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Priority Selector */}
                        <div>
                            <label className="block text-sm font-semibold text-gray-750 mb-2">Notification Priority</label>
                            <div className="grid grid-cols-4 gap-2">
                                {['low', 'normal', 'high', 'critical'].map(prio => (
                                    <button
                                        key={prio}
                                        type="button"
                                        onClick={() => setForm(prev => ({ ...prev, priority: prio }))}
                                        className={`py-2 px-3 text-xs font-bold rounded-lg border uppercase tracking-wider transition-all ${form.priority === prio
                                            ? prio === 'critical' ? 'bg-red-600 border-red-600 text-white shadow-md' :
                                              prio === 'high' ? 'bg-orange-500 border-orange-500 text-white shadow-md' :
                                              prio === 'normal' ? 'bg-primary border-primary text-primary-foreground shadow-md' :
                                              'bg-gray-600 border-gray-600 text-white shadow-md'
                                            : 'bg-surface border-gray-200 text-gray-600 hover:bg-gray-50'
                                            }`}
                                    >
                                        {prio}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Basic Fields */}
                        <div className="space-y-4">
                            {/* Title input */}
                            <div className="relative">
                                <label className="block text-sm font-semibold text-gray-755 mb-1.5 flex items-center gap-2">
                                    <FiMessageSquare className="text-gray-400" /> Title *
                                </label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        name="title"
                                        value={form.title}
                                        onChange={handleChange}
                                        placeholder="Enter notification title (e.g. Weekend Special offer! 🎉)"
                                        maxLength={80}
                                        required
                                        className="w-full pl-3.5 pr-10 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-semibold text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPicker(prev => prev === 'title' ? null : 'title')}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-primary transition-colors rounded-full"
                                    >
                                        <FiSmile size={18} />
                                    </button>
                                </div>
                                {showPicker === 'title' && (
                                    <div className="absolute z-50 mt-1 right-0 shadow-2xl rounded-xl border border-gray-100 bg-surface">
                                        <Suspense fallback={<div className="p-4 text-xs text-gray-500">Loading emoji picker...</div>}>
                                            <EmojiPicker onEmojiClick={handleEmojiClick} skinTonesDisabled width={300} height={350} />
                                        </Suspense>
                                    </div>
                                )}
                            </div>

                            {/* Body input */}
                            <div className="relative">
                                <label className="block text-sm font-semibold text-gray-755 mb-1.5">Message Body *</label>
                                <div className="relative">
                                    <textarea
                                        name="body"
                                        value={form.body}
                                        onChange={handleChange}
                                        placeholder="Write your custom notification body text..."
                                        maxLength={200}
                                        required
                                        rows={3}
                                        className="w-full pl-3.5 pr-10 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPicker(prev => prev === 'body' ? null : 'body')}
                                        className="absolute right-3 top-3 p-1.5 text-gray-400 hover:text-primary transition-colors rounded-full"
                                    >
                                        <FiSmile size={18} />
                                    </button>
                                </div>
                                {showPicker === 'body' && (
                                    <div className="absolute z-50 mt-1 right-0 shadow-2xl rounded-xl border border-gray-100 bg-surface">
                                        <Suspense fallback={<div className="p-4 text-xs text-gray-500">Loading emoji picker...</div>}>
                                            <EmojiPicker onEmojiClick={handleEmojiClick} skinTonesDisabled width={300} height={350} />
                                        </Suspense>
                                    </div>
                                )}
                            </div>

                            {/* Notification Image File Upload */}
                            <div>
                                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                    <FiImage className="text-primary" /> Notification Image (Optional)
                                </label>

                                {form.imageUrl ? (
                                    <div className="flex items-center justify-between gap-3 p-2.5 bg-emerald-50/60 border border-emerald-200/80 rounded-xl max-w-sm animate-fade-in">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <img src={form.imageUrl} alt="Uploaded notification preview" className="w-10 h-10 object-cover rounded-lg border border-emerald-200 shrink-0" />
                                            <div className="min-w-0">
                                                <span className="text-xs font-bold text-emerald-900 block truncate">Image Attached</span>
                                                <span className="text-[10px] text-emerald-700 font-medium flex items-center gap-1"><FiCheckCircle size={11} /> Ready to send</span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setForm(prev => ({ ...prev, imageUrl: '' }))}
                                            className="px-2.5 py-1 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-all shrink-0"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ) : (
                                    <label className={`inline-flex items-center gap-2 px-4 py-2.5 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 rounded-xl font-bold text-xs cursor-pointer transition-all ${uploadingImage ? 'opacity-50 pointer-events-none' : ''}`}>
                                        {uploadingImage ? <FiLoader className="animate-spin" size={15} /> : <FiUploadCloud size={15} />}
                                        <span>{uploadingImage ? 'Uploading Image...' : 'Upload Image File'}</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleImageFileUpload}
                                            disabled={uploadingImage}
                                            className="hidden"
                                        />
                                    </label>
                                )}
                            </div>

                            {/* CTA Button Text */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-semibold text-gray-755 mb-1.5">CTA Button Text</label>
                                    <input
                                        type="text"
                                        name="ctaText"
                                        value={form.ctaText}
                                        onChange={handleChange}
                                        placeholder="e.g. View Offer"
                                        className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-gray-755 mb-1.5 flex items-center gap-2">
                                        <FiLink className="text-gray-400" /> CTA URL/Route
                                    </label>
                                    <input
                                        type="text"
                                        name="url"
                                        value={form.url}
                                        onChange={handleChange}
                                        placeholder="/customer/services"
                                        className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono text-sm transition-all"
                                    />
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                                {QUICK_LINKS.map(ql => (
                                    <button
                                        key={ql.url}
                                        type="button"
                                        onClick={() => setForm(prev => ({ ...prev, url: ql.url }))}
                                        className={`px-3 py-1 text-xs rounded-full border transition-all ${form.url === ql.url
                                            ? 'bg-primary/10 border-primary text-primary font-semibold'
                                            : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                                            }`}
                                    >
                                        {ql.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Broadcast Scope Selection */}
                        <div className="pt-2">
                            <label className="block text-sm font-semibold text-gray-700 mb-2.5 flex items-center gap-2">
                                <FiTarget className="text-primary" /> Broadcast Scope *
                            </label>
                            <div className="flex gap-4">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setBroadcastScope('global');
                                        setForm(prev => ({ ...prev, targetZones: [] }));
                                    }}
                                    className={`flex-1 py-3 px-4 rounded-xl font-bold border-2 transition-all duration-200 ${broadcastScope === 'global'
                                        ? 'border-primary bg-primary/5 text-primary'
                                        : 'border-gray-200 text-gray-650 hover:border-gray-300 bg-surface'
                                        }`}
                                >
                                    🌐 Global Broadcast
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setBroadcastScope('zone_specific')}
                                    className={`flex-1 py-3 px-4 rounded-xl font-bold border-2 transition-all duration-200 ${broadcastScope === 'zone_specific'
                                        ? 'border-primary bg-primary/5 text-primary'
                                        : 'border-gray-200 text-gray-650 hover:border-gray-300 bg-surface'
                                        }`}
                                >
                                    📍 Zone-Targeted Broadcast
                                </button>
                            </div>
                        </div>

                        {/* Zone Selector & Segmentation */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">City Filter (Optional)</label>
                                <input
                                    type="text"
                                    name="city"
                                    value={form.city}
                                    onChange={handleChange}
                                    placeholder="e.g. Surat"
                                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">Min. Bookings (Optional)</label>
                                <input
                                    type="number"
                                    name="minBookings"
                                    min={0}
                                    value={form.minBookings}
                                    onChange={handleChange}
                                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm"
                                />
                            </div>
                        </div>

                        {broadcastScope === 'zone_specific' && (
                            <div className="animate-fade-in">
                                <HierarchicalZoneSelector
                                    zones={zones}
                                    selectedZoneIds={form.targetZones}
                                    onChange={(newZoneIds) => setForm(prev => ({ ...prev, targetZones: newZoneIds }))}
                                    label="Target Zones (State/City/Micro)"
                                />
                            </div>
                        )}

                        {/* Scheduling */}
                        <div className="pt-2">
                            <label className="flex items-center gap-2 cursor-pointer mb-3">
                                <input
                                    type="checkbox"
                                    checked={isScheduled}
                                    onChange={(e) => setIsScheduled(e.target.checked)}
                                    className="rounded border-gray-300 text-primary h-4 w-4"
                                />
                                <span className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                                    <FiClock className="text-primary" /> Schedule for later dispatch
                                </span>
                            </label>
                            {isScheduled && (
                                <div className="pl-6 animate-fade-in">
                                    <input
                                        type="datetime-local"
                                        name="scheduledTime"
                                        value={form.scheduledTime}
                                        onChange={handleChange}
                                        min={new Date().toISOString().slice(0, 16)}
                                        required={isScheduled}
                                        className="px-3.5 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm"
                                    />
                                    <p className="text-xs text-gray-500 mt-1.5">Automatically broadcast at selected timezone date & time.</p>
                                </div>
                            )}
                        </div>

                        {/* Banners */}
                        {status === 'success' && (
                            <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl p-4 flex gap-3 items-start">
                                <FiCheckCircle className="mt-0.5 text-green-500 flex-shrink-0" size={18} />
                                <div>
                                    <h4 className="font-bold text-sm">{message}</h4>
                                    {result && (
                                        <p className="text-xs mt-1 text-green-600">Successfully matched {result.sent} active users.</p>
                                    )}
                                </div>
                            </div>
                        )}
                        {status === 'error' && (
                            <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 flex gap-3 items-start">
                                <FiAlertCircle className="mt-0.5 text-red-500 flex-shrink-0" size={18} />
                                <div>
                                    <h4 className="font-bold text-sm">{message}</h4>
                                </div>
                            </div>
                        )}

                        {/* Test Delivery Panel */}
                        <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-3">
                            <div className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                                Send Test Message (Does not notify live audience)
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {form.channels.includes('email') && (
                                    <input
                                        type="email"
                                        value={testRecipient.email}
                                        onChange={(e) => setTestRecipient(prev => ({ ...prev, email: e.target.value }))}
                                        placeholder="Test email address"
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-surface"
                                    />
                                )}
                                {form.channels.includes('sms') && (
                                    <input
                                        type="text"
                                        value={testRecipient.phone}
                                        onChange={(e) => setTestRecipient(prev => ({ ...prev, phone: e.target.value }))}
                                        placeholder="Test phone (e.g. +919876543210)"
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-surface"
                                    />
                                )}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-1.5">
                                    {APPROVED_VARS.map(v => (
                                        <button
                                            key={v}
                                            type="button"
                                            onClick={() => setForm(prev => ({ ...prev, body: `${prev.body} ${v}`.trimStart() }))}
                                            className="px-2 py-0.5 text-[11px] font-mono bg-surface border border-gray-300 rounded-md hover:border-primary text-gray-700"
                                        >
                                            + {v}
                                        </button>
                                    ))}
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleSendTest}
                                    disabled={sendingTest}
                                >
                                    {sendingTest ? 'Sending Test...' : 'Send Test Delivery'}
                                </Button>
                            </div>
                        </div>

                        {/* Submit & Reset Actions */}
                        <div className="pt-5 border-t border-gray-200 flex gap-3">
                            <button
                                type="submit"
                                disabled={status === 'loading'}
                                className="flex-1 bg-primary hover:bg-teal-700 text-primary-foreground font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50"
                            >
                                {status === 'loading' ? (
                                    <><FiLoader className="animate-spin" /> Processing...</>
                                ) : (
                                    <><FiSend /> {isScheduled ? 'Schedule Campaign' : 'Review & Dispatch Campaign'}</>
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={resetForm}
                                className="bg-surface border border-gray-300 text-gray-700 font-bold px-6 py-3 rounded-xl hover:bg-gray-50 transition-all"
                            >
                                Reset
                            </button>
                        </div>
                    </form>
                </div>

                {/* Right Column: Audience Consent Summary & Phone Live Preview */}
                <div className="space-y-6">
                    {/* Est Card */}
                    <div className="bg-surface border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3">
                        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Eligible Consented Audience</h3>
                        <div className="flex items-baseline gap-2">
                            {estimating ? (
                                <span className="text-2xl font-black text-gray-400 animate-pulse">Calculating...</span>
                            ) : (
                                <span className="text-3xl font-black text-gray-900">{audienceEstimate?.eligibleCount ?? 0}</span>
                            )}
                            <span className="text-xs text-gray-500 font-semibold">recipients eligible</span>
                        </div>
                        {audienceEstimate && (
                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-100 text-[11px] text-gray-600">
                                <div>In-App: <strong>{audienceEstimate.channelEligibleCounts?.in_app ?? 0}</strong></div>
                                <div>Push: <strong>{audienceEstimate.channelEligibleCounts?.push ?? 0}</strong></div>
                                <div>Email: <strong>{audienceEstimate.channelEligibleCounts?.email ?? 0}</strong></div>
                                <div>SMS (Opt-in): <strong>{audienceEstimate.channelEligibleCounts?.sms ?? 0}</strong></div>
                                <div className="col-span-2 text-amber-700">
                                    Excluded (Unsubscribed): <strong>{audienceEstimate.unsubscribedCount ?? 0}</strong>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Live Preview UI */}
                    <div className="bg-surface rounded-2xl shadow-sm border border-gray-200 p-5 flex flex-col items-center">
                        <h3 className="text-sm font-bold text-gray-800 mb-6 w-full flex items-center gap-2">
                            <FiBell className="text-primary" /> Live Mock Preview
                        </h3>

                        <div className="relative w-[230px] h-[400px] border-[6px] border-gray-900 rounded-[2rem] shadow-xl overflow-hidden bg-gray-50 scale-95 origin-top">
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-20 h-4 bg-gray-900 rounded-b-xl z-20"></div>
                            <div className="absolute inset-0 bg-gradient-to-br from-teal-500/5 via-white to-blue-500/5"></div>
                            <div className="px-4 pt-2.5 flex justify-between items-center text-[8px] font-bold text-gray-400 relative z-10">
                                <span>9:41 AM</span>
                                <div className="flex gap-1 items-center">
                                    <span className="w-2.5 h-1 border border-gray-400 rounded-sm"></span>
                                </div>
                            </div>

                            <div className="mt-4 px-2 relative z-10">
                                <div
                                    key={form.title + form.body}
                                    className="bg-white/90 backdrop-blur-md rounded-xl shadow-lg border border-white/50 p-2.5 flex gap-2 items-start"
                                >
                                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 border border-primary/20 overflow-hidden">
                                        {!logoLoaded && <FiBell className="text-primary" size={14} />}
                                        <img
                                            src="/icon-192.png"
                                            alt="App"
                                            className={`w-6 h-6 object-contain transition-opacity duration-250 ${logoLoaded ? 'opacity-100' : 'opacity-0 absolute'}`}
                                            onLoad={() => setLogoLoaded(true)}
                                            onError={() => setLogoLoaded(false)}
                                        />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-center mb-0.5">
                                            <span className="text-[7px] font-bold text-primary uppercase tracking-tight">SERVICE PLATFORM</span>
                                            <span className="text-[7px] text-gray-450">now</span>
                                        </div>
                                        <div className="text-[10px] font-black text-gray-900 leading-tight truncate">
                                            {form.title || 'Notification Title'}
                                        </div>
                                        <div className="text-[9px] text-gray-600 line-clamp-3 mt-0.5 leading-snug">
                                            {form.body || 'Your message text body will preview here...'}
                                        </div>
                                        {form.imageUrl && (
                                            <img src={form.imageUrl} className="mt-1.5 w-full h-16 object-cover rounded-lg" alt="Attached Preview" />
                                        )}
                                        {form.ctaText && (
                                            <div className="mt-2 text-center text-[8px] bg-primary text-primary-foreground py-1 rounded font-bold uppercase tracking-wider">
                                                {form.ctaText}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div className="absolute bottom-1 w-14 h-0.5 bg-gray-300 rounded-full left-1/2 -translate-x-1/2"></div>
                        </div>
                    </div>
                </div>
            </div>

            <ConfirmDialog
                isOpen={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={executeBroadcast}
                title={isScheduled ? 'Confirm Scheduled Campaign' : 'Confirm Campaign Dispatch'}
                message={`Send "${form.campaignName || form.title}" via ${form.channels.join(', ').toUpperCase()} to ${audienceEstimate?.eligibleCount ?? 0} eligible consented recipients?`}
                confirmText={isScheduled ? 'Schedule' : 'Send Campaign'}
                type="confirm"
            />
        </div>
    );
};

export default ComposeNotification;
