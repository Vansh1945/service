import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import StatCard from '../../../components/ui/StatCard';
import { useAuth } from '../../../context/auth';
import * as FeedbackService from '../../../services/FeedbackService';
import {
  Star, User, MessageSquare, Eye, X,
  BarChart3, CheckCircle, Slash
} from 'lucide-react';
import {
  PageContainer,
  PageHeader,
  SearchAndFilterToolbar,
  DataTable,
} from '../../../components/shared';
import { useAdminFilter } from '../../../context/AdminFilterContext';
import { formatDate } from '../../../utils/format';
const AdminFeedback = () => {
  const { API, showToast } = useAuth();
  const navigate = useNavigate();
  const { reset } = useAdminFilter();
  const [feedbacks, setFeedbacks] = useState([]);
  const [selectedFeedback, setSelectedFeedback] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [stats, setStats] = useState({ total: 0, averageRating: 0, providerFeedback: 0, serviceFeedback: 0 });
  const [loading, setLoading] = useState(true);

  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') || '';
  const [filters, setFilters] = useState({ rating: '', type: '', search: urlSearch, startDate: '', endDate: '' });

  useEffect(() => {
    setFilters(prev => ({ ...prev, search: urlSearch }));
  }, [urlSearch]);

  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 0 });

  const ratingOptions = [
    { value: '', label: 'All Ratings' },
    { value: '5', label: '5 Stars' },
    { value: '4', label: '4 Stars' },
    { value: '3', label: '3 Stars' },
    { value: '2', label: '2 Stars' },
    { value: '1', label: '1 Star' },
  ];

  const typeOptions = [
    { value: '', label: 'All Types' },
    { value: 'provider', label: 'Provider Feedback' },
    { value: 'service', label: 'Service Feedback' },
  ];

  const fetchFeedbacks = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: pagination.limit,
        ...(filters.rating && { rating: filters.rating }),
        ...(filters.type && { type: filters.type }),
        ...(filters.search && { search: filters.search }),
        ...(filters.startDate && { startDate: filters.startDate }),
        ...(filters.endDate && { endDate: filters.endDate })
      };

      const response = await FeedbackService.getAllFeedbacks(params);
      const data = response.data;
      const list = data.data || [];
      setFeedbacks(list);
      setPagination(p => ({ ...p, total: data.total || 0, pages: data.pages || 1 }));
      calculateStats(list);
    } catch (err) {
      console.error(err);
      showToast('Failed to fetch feedbacks', 'error');
    } finally {
      setLoading(false);
    }
  };

  const calculateStats = (list) => {
    let totalRating = 0, ratingCount = 0, providerFeedback = 0, serviceFeedback = 0;
    list.forEach(fb => {
      if (fb.providerFeedback?.rating) { totalRating += fb.providerFeedback.rating; ratingCount++; providerFeedback++; }
      if (fb.serviceFeedback?.rating) { totalRating += fb.serviceFeedback.rating; ratingCount++; serviceFeedback++; }
    });
    setStats({ total: list.length, averageRating: ratingCount > 0 ? (totalRating / ratingCount).toFixed(1) : 0, providerFeedback, serviceFeedback });
  };

  const fetchFeedbackDetails = async (id) => {
    try {
      const response = await FeedbackService.getFeedbackAdmin(id);
      const data = response.data;
      setSelectedFeedback(data.data);
      setShowModal(true);
    } catch {
      showToast('Failed to fetch feedback details', 'error');
    }
  };

  const handleToggleApproval = async (id) => {
    try {
      const response = await FeedbackService.toggleFeedbackApproval(id);
      if (response.data.success) {
        showToast(response.data.message, 'success');
        // Update local state
        setFeedbacks(prev => prev.map(f =>
          f._id === id
            ? { ...f, serviceFeedback: { ...f.serviceFeedback, isApproved: !f.serviceFeedback.isApproved } }
            : f
        ));
        if (selectedFeedback && selectedFeedback._id === id) {
          setSelectedFeedback(prev => ({
            ...prev,
            serviceFeedback: { ...prev.serviceFeedback, isApproved: !prev.serviceFeedback.isApproved }
          }));
        }
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to update approval status', 'error');
    }
  };

  const handleFilterChange = (key, value) => {
    setFilters(p => ({ ...p, [key]: value }));
    setPagination(p => ({ ...p, page: 1 }));
  };
  const clearFilters = () => {
    reset(() => {
      setFilters({ rating: '', type: '', search: '', startDate: '', endDate: '' });
      setPagination(p => ({ ...p, page: 1 }));
    }, () => fetchFeedbacks());
  };

  useEffect(() => { fetchFeedbacks(); }, [filters, pagination.page]);


  const renderStars = (rating) => (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map(s => (
        <Star key={s} className={`w-3 h-3 ${s <= rating ? 'fill-current text-yellow-500' : 'text-gray-300'}`} />
      ))}
    </div>
  );

  const getRatingColor = (rating) => {
    if (rating >= 4) return 'text-green-700 bg-green-50 border-green-200';
    if (rating >= 3) return 'text-yellow-700 bg-yellow-50 border-yellow-200';
    if (rating >= 2) return 'text-orange-700 bg-orange-50 border-orange-200';
    return 'text-red-700 bg-red-50 border-red-200';
  };



  return (
    <PageContainer>
      <PageHeader
        title="Feedback Management"
        subtitle="Monitor and review customer feedback across all bookings"
      />

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title="Total Feedback"
          value={stats.total}
          icon={MessageSquare}
          iconBg="bg-primary/10"
          iconColor="text-primary"
        />
        <StatCard
          title="Avg Rating"
          value={`${stats.averageRating}/5`}
          icon={Star}
          iconBg="bg-yellow-500/10"
          iconColor="text-yellow-600"
        />
        <StatCard
          title="Provider Reviews"
          value={stats.providerFeedback}
          icon={User}
          iconBg="bg-green-500/10"
          iconColor="text-green-600"
        />
        <StatCard
          title="Service Reviews"
          value={stats.serviceFeedback}
          icon={BarChart3}
          iconBg="bg-purple-500/10"
          iconColor="text-purple-600"
        />
      </div>

      {/* Filters */}
      <SearchAndFilterToolbar
        searchValue={filters.search || ''}
        onSearchChange={(e) => handleFilterChange('search', e.target.value)}
        onSearchClear={() => {
          handleFilterChange('search', '');
          const params = new URLSearchParams(window.location.search);
          if (params.has('search')) {
            params.delete('search');
            const qs = params.toString();
            navigate(qs ? `?${qs}` : window.location.pathname, { replace: true });
          }
        }}
        searchPlaceholder="Search feedback by comment, customer, provider, service..."
        filters={filters}
        onFilterChange={handleFilterChange}
        onClearAll={clearFilters}
        primaryFilters={[
          { key: 'rating', label: 'Rating', type: 'select', options: ratingOptions },
          { key: 'type', label: 'Type', type: 'select', options: typeOptions },
          { key: 'startDate', label: 'Start Date', type: 'date' },
          { key: 'endDate', label: 'End Date', type: 'date' },
        ]}
      />

      {/* Table */}
      <DataTable
        isLoading={loading}
        data={feedbacks}
        rowKey="_id"
        toolbarProps={{
          title: 'All Feedback',
          totalCount: pagination.total,
        }}
        emptyTitle="No Feedback Found"
        emptyMessage="Try adjusting your filters"
        pagination={{
          currentPage: pagination.page,
          totalPages: pagination.pages,
          totalItems: pagination.total,
          limit: pagination.limit,
          onPageChange: (page) => setPagination(prev => ({ ...prev, page })),
        }}
        columns={[
          {
            header: 'Customer',
            key: 'customer',
            render: (fb) => (
              <div>
                <p className="text-sm font-medium text-secondary">{fb.customer?.name || 'Unknown'}</p>
                <p className="text-xs text-gray-400">{fb.customer?.email || 'N/A'}</p>
              </div>
            ),
          },
          {
            header: 'Provider',
            key: 'provider',
            render: (fb) => <span className="text-sm text-secondary">{fb.providerFeedback?.provider?.name || 'N/A'}</span>,
          },
          {
            header: 'Service',
            key: 'service',
            render: (fb) => <span className="text-sm text-secondary">{fb.serviceFeedback?.service?.title || 'N/A'}</span>,
          },
          {
            header: 'Provider Rating',
            key: 'providerRating',
            render: (fb) => fb.providerFeedback?.rating ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {renderStars(fb.providerFeedback.rating)}
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getRatingColor(fb.providerFeedback.rating)}`}>
                    {fb.providerFeedback.rating}
                  </span>
                </div>
                {fb.providerFeedback.comment && (
                  <p className="text-[10px] text-gray-400 italic line-clamp-1 max-w-[120px]" title={fb.providerFeedback.comment}>
                    "{fb.providerFeedback.comment}"
                  </p>
                )}
              </div>
            ) : <span className="text-xs text-gray-400">—</span>,
          },
          {
            header: 'Service Rating',
            key: 'serviceRating',
            render: (fb) => fb.serviceFeedback?.rating ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {renderStars(fb.serviceFeedback.rating)}
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getRatingColor(fb.serviceFeedback.rating)}`}>
                    {fb.serviceFeedback.rating}
                  </span>
                </div>
                {fb.serviceFeedback.comment && (
                  <p className="text-[10px] text-gray-400 italic line-clamp-1 max-w-[120px]" title={fb.serviceFeedback.comment}>
                    "{fb.serviceFeedback.comment}"
                  </p>
                )}
              </div>
            ) : <span className="text-xs text-gray-400">—</span>,
          },
          {
            header: 'Date',
            key: 'createdAt',
            render: (fb) => <span className="text-sm text-gray-500">{formatDate(fb.createdAt)}</span>,
          },
          {
            header: 'Status',
            key: 'status',
            render: (fb) => fb.serviceFeedback?.isApproved ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-success-light text-success border border-green-200">
                <CheckCircle size={10} /> Approved
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-warning-light text-warning border border-yellow-200">
                <Slash size={10} /> Pending
              </span>
            ),
          },
          {
            header: 'Actions',
            key: 'actions',
            align: 'right',
            render: (fb) => (
              <button
                type="button"
                onClick={() => fetchFeedbackDetails(fb._id)}
                className="inline-flex items-center gap-1 text-xs text-primary border border-primary/30 px-3 py-1.5 rounded-lg hover:bg-primary/10 transition-colors"
              >
                <Eye size={14} /> View
              </button>
            ),
          },
        ]}
      />

      {/* ── Details Modal ── */}
      {showModal && selectedFeedback && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-surface rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center sticky top-0 bg-surface z-10">
              <h3 className="text-lg font-semibold text-secondary">Feedback Details</h3>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Customer */}
              <div className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                <h4 className="font-semibold text-secondary mb-3 flex items-center gap-2">
                  <User className="text-primary" size={16} /> Customer
                </h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[['Name', selectedFeedback.customer?.name], ['Email', selectedFeedback.customer?.email]].map(([label, val]) => (
                    <div key={label}>
                      <p className="text-xs text-gray-400">{label}</p>
                      <p className="font-medium text-secondary">{val || 'N/A'}</p>
                    </div>
                  ))}
                  <div>
                    <p className="text-xs text-gray-400">Booking ID</p>
                    <p className="font-medium text-primary">
                      {selectedFeedback.booking?.bookingId || selectedFeedback.booking?._id || 'N/A'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Provider Feedback */}
              <div className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                <h4 className="font-semibold text-secondary mb-3 flex items-center gap-2">
                  <User className="text-primary" size={16} /> Provider Feedback
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Provider</span>
                    <span className="font-medium text-secondary">{selectedFeedback.providerFeedback?.provider?.name || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Rating</span>
                    <div className="flex items-center gap-2">
                      {renderStars(selectedFeedback.providerFeedback?.rating || 0)}
                      <span className="font-medium text-secondary">{selectedFeedback.providerFeedback?.rating || 'N/A'}/5</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500">Comment</span>
                    <p className="mt-1 p-3 bg-surface rounded border border-gray-100 text-secondary text-sm">
                      {selectedFeedback.providerFeedback?.comment || 'No comment provided'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Service Feedback */}
              <div className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                <h4 className="font-semibold text-secondary mb-3 flex items-center gap-2">
                  <MessageSquare className="text-primary" size={16} /> Service Feedback
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Service</span>
                    <span className="font-medium text-secondary">{selectedFeedback.serviceFeedback?.service?.title || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Rating</span>
                    <div className="flex items-center gap-2">
                      {renderStars(selectedFeedback.serviceFeedback?.rating || 0)}
                      <span className="font-medium text-secondary">{selectedFeedback.serviceFeedback?.rating || 'N/A'}/5</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500">Comment</span>
                    <p className="mt-1 p-3 bg-surface rounded border border-gray-100 text-secondary text-sm">
                      {selectedFeedback.serviceFeedback?.comment || 'No comment provided'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-200">
                    <span className="text-sm font-medium text-secondary">Comment Visibility</span>
                    <button
                      onClick={() => handleToggleApproval(selectedFeedback._id)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${selectedFeedback.serviceFeedback?.isApproved
                        ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200'
                        : 'bg-green-50 text-green-600 hover:bg-green-100 border border-green-200'
                        }`}
                    >
                      {selectedFeedback.serviceFeedback?.isApproved ? (
                        <><Slash size={16} /> Hide Comment</>
                      ) : (
                        <><CheckCircle size={16} /> Approve Comment</>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Submission */}
              <div className="flex justify-between text-xs text-gray-400 pt-1 border-t border-gray-100">
                <span>Submitted: {formatDate(selectedFeedback.createdAt)}</span>
                <span>Updated: {formatDate(selectedFeedback.updatedAt)}</span>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm font-medium text-secondary bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
};

export default AdminFeedback;