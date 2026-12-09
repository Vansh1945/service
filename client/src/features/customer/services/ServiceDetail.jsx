import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useAuth } from '../../../context/auth';
import {
  MdStar, MdCheck,
  MdChevronRight, MdShare, MdArrowBack, MdArrowForward,
  MdHome, MdHelpOutline
} from 'react-icons/md';
import {
  StarIcon as StarIconSolid, ShieldCheckIcon, CheckBadgeIcon,
  WrenchIcon, UserIcon, ClockIcon,
  ChatBubbleLeftEllipsisIcon, ChevronDownIcon
} from '@heroicons/react/24/outline';
import LoadingSpinner from '../../../components/ui/Loader';
import RelatedServicesComponent from './components/RelatedServices';
import ErrorState from '../../../components/ui/Error';
import { getPublicServiceById, getServicesByCategory } from '../../../services/ServiceService';
import { getMergedPrice as getMergedPriceUtil } from '../../../utils/surge';
import useCategory from '../../../hooks/useCategory';
import { formatCurrency, formatDate, formatDuration } from '../../../utils/format';
import { resolveActiveSurcharges } from '../../../services/SurgeService';

const parseArrayField = (field) => {
  if (!field) return [];
  if (Array.isArray(field)) {
    return field.flatMap(item => parseArrayField(item)).filter(Boolean);
  }
  if (typeof field === 'string') {
    const trimmed = field.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        return parseArrayField(JSON.parse(trimmed));
      } catch {
        // fallback to plain string splitting
      }
    }
    return field
      .replace(/[[\]"\\]/g, ' ')
      .trim()
      .split(',')
      .map(item => item.trim())
      .filter(Boolean);
  }
  return [String(field)];
};

const ServiceDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast, isAuthenticated, user, systemSettings = {} } = useAuth();

  // ==================== STATE MANAGEMENT ====================
  const [service, setService] = useState(null);
  const [relatedServices, setRelatedServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('Overview');
  const [openAccordion, setOpenAccordion] = useState(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [imageLoading, setImageLoading] = useState(true);
  const [allImages, setAllImages] = useState([]);
  const { categories } = useCategory();
  const [activeSurcharges, setActiveSurcharges] = useState([]);
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Fetch active surcharges
  useEffect(() => {
    const fetchSurcharges = async () => {
      try {
        const params = {};
        if (user?.address?.lat && user?.address?.lng) {
          params.lat = user.address.lat;
          params.lng = user.address.lng;
        }
        const response = await resolveActiveSurcharges(params);
        if (response.data?.success) {
          setActiveSurcharges(response.data.data || []);
        }
      } catch (err) {
        console.error("Error fetching active surcharges:", err);
      }
    };
    fetchSurcharges();
  }, [user]);

  // Helper to get merged price (base price + active demand surge)
  const getMergedPrice = (basePrice) => {
    return getMergedPriceUtil(basePrice, activeSurcharges);
  };

  // ==================== HELPER FUNCTIONS ====================

  const toggleAccordion = (index) => {
    setOpenAccordion(openAccordion === index ? null : index);
  };

  const nextImage = () => {
    setCurrentImageIndex(prev => prev === allImages.length - 1 ? 0 : prev + 1);
  };

  const prevImage = () => {
    setCurrentImageIndex(prev => prev === 0 ? allImages.length - 1 : prev - 1);
  };

  const handleImageLoad = () => {
    setImageLoading(false);
  };


  // ==================== MEMOIZED VALUES ====================
  const categoryName = useMemo(() => {
    if (!service?.category) return 'Uncategorized';
    if (typeof service.category === 'object' && (service.category.name || service.category.label)) {
      return service.category.name || service.category.label;
    }
    if (typeof service.category === 'string' && categories.length > 0) {
      const category = categories.find(cat => cat.value === service.category);
      return category ? category.label : 'Uncategorized';
    }
    if (typeof service.category === 'object' && service.category.value && categories.length > 0) {
      const category = categories.find(cat => cat.value === service.category.value);
      return category ? category.label : 'Uncategorized';
    }
    if (typeof service.category === 'object' && service.category._id && categories.length > 0) {
      const category = categories.find(cat => cat.value === service.category._id);
      return category ? category.label : 'Uncategorized';
    }
    return 'Uncategorized';
  }, [service, categories]);

  const getCategoryId = useMemo(() => {
    if (!service?.category) return '';
    if (typeof service.category === 'object' && service.category._id) {
      return service.category._id;
    }
    if (typeof service.category === 'string') {
      return service.category;
    }
    return '';
  }, [service]);

  const ratingDistribution = useMemo(() => {
    const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (service?.feedback && service.feedback.length > 0) {
      for (const review of service.feedback) {
        if (distribution[review.rating] !== undefined) {
          distribution[review.rating]++;
        }
      }
    }
    return distribution;
  }, [service?.feedback]);

  // ==================== API CALLS ====================

  const fetchServiceData = async () => {
    try {
      setLoading(true);
      setError(null);

      const serviceResponse = await getPublicServiceById(id);
      const serviceData = serviceResponse.data;

      if (!serviceData.success || !serviceData.data) {
        throw new Error(serviceData.message || 'Service not found');
      }

      const serviceDetails = serviceData.data;
      setService(serviceDetails);

      // Process images
      const images = serviceDetails.images || [];
      setAllImages(images.length > 0 ? images : [
        'https://images.unsplash.com/photo-1581093458791-8a0a1ac4e8e8?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80'
      ]);

      // Fetch related services
      if (serviceDetails.category) {
        try {
          const categoryId = typeof serviceDetails.category === 'object' ? serviceDetails.category._id : serviceDetails.category;
          const relatedResponse = await getServicesByCategory(categoryId);
          const relatedData = relatedResponse.data;

          if (relatedData.success) {
            const filteredRelated = relatedData.data.filter(s => s._id !== serviceDetails._id);
            setRelatedServices(filteredRelated);
          }
        } catch (relatedError) {
          console.log('Failed to fetch related services:', relatedError);
        }
      }
    } catch (err) {
      setError(err);
      showToast(err.message || 'Failed to load service', 'error');
    } finally {
      setLoading(false);
    }
  };


  // ==================== EVENT HANDLERS ====================
  const handleBookNow = () => {
    if (!isAuthenticated) {
      showToast('Please login to book services', 'error');
      navigate('/login', { state: { from: `/customer/services/${id}` } });
      return;
    }
    navigate(`/customer/book-service/${id}`, {
      state: { serviceDetails: service, prefillBooking: location.state?.prefillBooking }
    });
  };

  const handleShare = async () => {
    const shareData = {
      title: service?.title,
      text: `Check out this ${service?.title} service from ${systemSettings.companyName || "Raj Electrical Service"}`,
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        console.log('Error sharing:', err);
      }
    } else {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('Link copied to clipboard!', 'success');
      } catch (err) {
        console.log('Error copying to clipboard:', err);
      }
    }
  };

  // ==================== EFFECTS ====================

  useEffect(() => {
    if (id) fetchServiceData();
  }, [id]);

  // ==================== RENDER COMPONENTS ====================
  const serviceIncludes = useMemo(() => {
    const includes = parseArrayField(service?.serviceIncludes);
    return includes.length > 0 ? includes : parseArrayField(service?.specialNotes);
  }, [service]);
  const serviceExcludes = useMemo(() => parseArrayField(service?.serviceExcludes), [service]);
  const serviceGuarantees = useMemo(() => parseArrayField(service?.serviceGuarantees), [service]);
  const prerequisites = useMemo(() => parseArrayField(service?.prerequisites), [service]);
  const materialsUsed = useMemo(() => parseArrayField(service?.materialsUsed), [service]);


  // ==================== LOADING STATE ====================
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  // ==================== ERROR STATE ====================
  if (error || !service) {
    return (
      <ErrorState
        error={error}
        title={!service && !error ? "Service Not Found" : undefined}
        message={!service && !error ? "We couldn't find the service you are looking for." : undefined}
        onRetry={() => { setError(null); fetchServiceData(); }}
        onBack={() => navigate('/customer/services')}
        backText="Browse Services"
        showHome
      />
    );
  }

  const companyName = systemSettings.companyName || 'Raj Electrical Services';

  // Structured Data Schema for Service and BreadcrumbList
  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "name": service.title,
    "description": service.shortDescription || service.description || `Professional ${service.title} services by ${companyName}.`,
    "provider": {
      "@type": "LocalBusiness",
      "name": companyName,
      "telephone": systemSettings.supportPhone || "+91 98765 43210"
    },
    "areaServed": "India",
    "offers": {
      "@type": "Offer",
      "price": service.discountPrice || service.basePrice || 0,
      "priceCurrency": "INR",
      "availability": service.isActive !== false ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
    },
    ...(service.ratingCount > 0 ? {
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": service.averageRating || 5,
        "reviewCount": service.ratingCount
      }
    } : {})
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": "Home",
        "item": "https://rajelectricalservices.vercel.app/customer/services"
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": categoryName,
        "item": `https://rajelectricalservices.vercel.app/customer/services-list?category=${getCategoryId}`
      },
      {
        "@type": "ListItem",
        "position": 3,
        "name": service.title,
        "item": `https://rajelectricalservices.vercel.app/customer/services/${id}`
      }
    ]
  };

  return (
    <main className="min-h-screen bg-surface font-inter">
      <Helmet>
        <title>{`${service.title} | ${companyName}`}</title>
        <meta name="description" content={service.shortDescription || service.description?.slice(0, 160) || `Book expert ${service.title} service from ${companyName}. Verified electricians, transparent pricing, and instant booking.`} />
        <meta name="keywords" content={`${service.title}, ${categoryName}, electrical service, electrician booking, ${companyName}`} />
        <link rel="canonical" href={`https://rajelectricalservices.vercel.app/customer/services/${id}`} />
        <meta property="og:title" content={`${service.title} | ${companyName}`} />
        <meta property="og:description" content={service.shortDescription || service.description?.slice(0, 160) || `Book expert ${service.title} service from ${companyName}.`} />
        <meta property="og:url" content={`https://rajelectricalservices.vercel.app/customer/services/${id}`} />
        <meta property="og:type" content="website" />
        <meta property="og:image" content={allImages[0] || "https://rajelectricalservices.vercel.app/og-image.jpg"} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`${service.title} | ${companyName}`} />
        <meta name="twitter:description" content={service.shortDescription || service.description?.slice(0, 160) || `Book expert ${service.title} service from ${companyName}.`} />
        <meta name="twitter:image" content={allImages[0] || "https://rajelectricalservices.vercel.app/og-image.jpg"} />
        <script type="application/ld+json">
          {JSON.stringify(serviceSchema)}
        </script>
        <script type="application/ld+json">
          {JSON.stringify(breadcrumbSchema)}
        </script>
      </Helmet>

      {/* Breadcrumb Section */}
      <div className="max-w-[95%] mx-auto px-4 py-4 sm:px-6 lg:px-8">
        <nav className="flex text-xs md:text-sm text-gray-500 font-medium" aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 sm:gap-2">
            <li>
              <Link to="/customer/services" className="hover:text-primary transition-colors flex items-center whitespace-nowrap">
                <MdHome className="w-4 h-4 mr-0.5" />
                Home
              </Link>
            </li>
            <MdChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-hidden="true" />
            <li className="truncate max-w-[100px] sm:max-w-[150px]">
              <button type="button" onClick={() => navigate(`/customer/services-list?category=${getCategoryId}`)} className="hover:text-primary transition-colors truncate whitespace-nowrap block w-full text-left">
                {categoryName}
              </button>
            </li>
            <MdChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-hidden="true" />
            <li aria-current="page" className="text-secondary font-semibold truncate max-w-[120px] sm:max-w-[200px] whitespace-nowrap">
              {service.title}
            </li>
          </ol>
        </nav>
      </div>

      {/* Main Content Grid */}
      <div className="max-w-[95%] mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        <article aria-labelledby="service-title" className="bg-surface rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
          <div className="md:grid md:grid-cols-2 gap-10 p-6 lg:p-10">

            {/* Left Column: Image Section with Thumbnails */}
            <div className="flex flex-col-reverse md:flex-row gap-4">
              {/* Thumbnails Column/Row */}
              {allImages.length > 1 && (
                <div className="flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-y-auto pb-2 md:pb-0 scrollbar-hide w-full md:w-20 max-h-[80px] md:max-h-[400px] flex-shrink-0">
                  {allImages.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCurrentImageIndex(idx)}
                      className={`w-14 h-14 md:w-16 md:h-16 rounded-xl overflow-hidden border-2 bg-gray-50 flex-shrink-0 transition-all ${currentImageIndex === idx ? 'border-primary shadow-md scale-95' : 'border-gray-200 hover:border-gray-300'
                        }`}
                    >
                      <img src={img} alt={`${service?.title || 'Service'} thumbnail ${idx + 1}`} loading="lazy" decoding="async" width={64} height={64} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {/* Main Image Container */}
              <div className="relative aspect-[4/3] md:aspect-square md:max-h-[400px] w-full rounded-2xl overflow-hidden bg-gray-50 border border-gray-100 group flex-1">
                {imageLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/60 z-10">
                    <LoadingSpinner />
                  </div>
                )}
                <img
                  src={allImages[currentImageIndex]}
                  alt={service?.title || "Service Details Image"}
                  loading="eager"
                  decoding="async"
                  width={400}
                  height={400}
                  className={`w-full h-full object-contain transition-all duration-500 ${imageLoading ? 'opacity-0' : 'opacity-100'}`}
                  onLoad={handleImageLoad}
                />

                {/* Counter Overlay */}
                {allImages.length > 1 && (
                  <div className="hidden md:block absolute bottom-3 right-3 bg-black/60 text-white text-[10px] font-black px-2 py-1 rounded-md backdrop-blur-sm z-20 tracking-widest">
                    {currentImageIndex + 1} / {allImages.length}
                  </div>
                )}

                {allImages.length > 1 && (
                  <div className="hidden md:flex absolute inset-x-3 top-1/2 -translate-y-1/2 justify-between opacity-0 group-hover:opacity-100 transition-opacity z-20">
                    <button onClick={(e) => { e.stopPropagation(); prevImage(); }} aria-label="Previous image" className="p-1.5 rounded-full bg-white/90 shadow-md text-gray-600 hover:text-primary hover:bg-surface transition-all">
                      <MdArrowBack size={18} />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); nextImage(); }} aria-label="Next image" className="p-1.5 rounded-full bg-white/90 shadow-md text-gray-600 hover:text-primary hover:bg-surface transition-all">
                      <MdArrowForward size={18} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Service Details */}
            <div className="flex flex-col h-full mt-6 md:mt-0 justify-between">
              <div className="space-y-6">
                <header className="space-y-2">
                  <span className="text-[10px] font-extrabold bg-teal-50 text-primary px-2.5 py-1 rounded-lg border border-teal-100/50 uppercase tracking-widest inline-block">
                    {categoryName}
                  </span>

                  <h1 id="service-title" className="text-2xl lg:text-3xl font-extrabold text-secondary tracking-tight leading-tight pt-1">
                    {service.title}
                  </h1>

                  {/* Rating & Dynamic details */}
                  <div className="flex items-center gap-3 text-xs text-gray-500 font-medium">
                    <div className="flex items-center gap-1">
                      <MdStar className="text-amber-500 w-4 h-4" />
                      <span className="font-bold text-secondary">{service.averageRating?.toFixed(1) || '0.0'}</span>
                      <span>({service.ratingCount || 0} Reviews)</span>
                    </div>
                    <span>•</span>
                    <span className="bg-gray-100 px-2 py-0.5 rounded text-[10px] font-bold text-gray-600">
                      Verified Service
                    </span>
                  </div>
                </header>

                {/* Unified Price & CTA Row */}
                <div className="bg-gray-50/70 p-4 rounded-2xl border border-gray-100 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-col">
                    <div className="flex items-baseline gap-1.5">
                      {service.discountPrice ? (
                        <>
                          <span className="text-2xl lg:text-3xl font-black text-emerald-600">
                            {formatCurrency(getMergedPrice(service.discountPrice))}
                          </span>
                          <span className="text-sm line-through text-gray-400 font-normal">
                            {formatCurrency(getMergedPrice(service.basePrice))}
                          </span>
                        </>
                      ) : (
                        <span className="text-2xl lg:text-3xl font-black text-emerald-600">
                          {formatCurrency(getMergedPrice(service.basePrice))}
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                        {service.discountPrice ? 'Special Offer' : 'Standard Rate'}
                      </span>
                    </div>
                    <span className="text-[10px] text-gray-400 font-medium mt-0.5">
                      Inclusive of all taxes
                    </span>
                  </div>

                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      onClick={handleBookNow}
                      className="flex-1 sm:flex-none text-center bg-accent hover:bg-accent/95 text-accent-foreground font-extrabold py-3 px-6 rounded-xl shadow-md shadow-accent/10 transition-all active:scale-95 text-xs tracking-wider uppercase whitespace-nowrap"
                    >
                      Book Service Now
                    </button>
                    <button
                      onClick={handleShare}
                      aria-label="Share service"
                      className="p-3 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition-all active:scale-95 flex-shrink-0"
                    >
                      <MdShare size={18} />
                    </button>
                  </div>
                </div>

                {/* Key Specifications Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-2xl border border-gray-100">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Duration</span>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-secondary">
                      <ClockIcon className="w-4 h-4 text-primary" />
                      <span>{service.duration || 1} Hr</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Warranty</span>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-secondary">
                      <ShieldCheckIcon className="w-4 h-4 text-primary" />
                      <span>{service.warranty?.duration ? `${service.warranty.duration} ${service.warranty.unit}` : 'Standard'}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Service Type</span>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-secondary capitalize">
                      <WrenchIcon className="w-4 h-4 text-primary" />
                      <span>{service.serviceType || 'Standard'}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Featured</span>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-secondary">
                      <StarIconSolid className="w-4 h-4 text-amber-500" />
                      <span>{service.isFeatured ? 'Yes' : 'No'}</span>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>
        </article>
      </div>

      {/* Tabs / Bottom Section (FAQ & Reviews) */}
      <div className="max-w-[95%] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-4">
        <div className="border-b border-gray-200 mb-6 overflow-x-auto scrollbar-hide">
          <nav className="flex space-x-8 min-w-max" aria-label="Service Details Tabs">
            {['Overview', 'Specifications', 'Reviews'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-3 px-1 border-b-2 font-semibold text-xs md:text-sm tracking-wide transition-all ${activeTab === tab
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
                  }`}
              >
                {tab === 'Reviews' ? `Customer Reviews (${service.ratingCount || 0})` : tab}
              </button>
            ))}
          </nav>
        </div>

        <div className="animate-fade-in min-h-[250px]">
          {activeTab === 'Overview' && (
            <section aria-labelledby="service-details-heading" className="bg-surface rounded-2xl border border-gray-100 p-6 shadow-sm space-y-6">
              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <h2 id="service-details-heading" className="text-base md:text-lg font-bold text-secondary border-l-4 border-primary pl-3">Service Details</h2>
                  <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line">{service.description}</p>
                </div>
                {serviceGuarantees.length > 0 && (
                  <section aria-labelledby="service-guarantees-heading" className="space-y-4">
                    <h2 id="service-guarantees-heading" className="text-base md:text-lg font-bold text-secondary border-l-4 border-primary pl-3">Service Guarantees</h2>
                    <div className="grid grid-cols-2 gap-3">
                      {serviceGuarantees.map((text, index) => {
                        const icons = [
                          <ShieldCheckIcon className="w-4.5 h-4.5" />,
                          <UserIcon className="w-4.5 h-4.5" />,
                          <ClockIcon className="w-4.5 h-4.5" />,
                          <CheckBadgeIcon className="w-4.5 h-4.5" />
                        ];
                        return (
                          <div key={index} className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-xl">
                            <div className="text-primary">{icons[index % 4]}</div>
                            <span className="text-xs font-semibold text-gray-600">{text}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>

              {/* Service Includes & Excludes */}
              {(serviceIncludes.length > 0 || serviceExcludes.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-gray-100">
                  {/* Service Includes */}
                  {serviceIncludes.length > 0 && (
                    <div className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100 space-y-3">
                      <h3 className="text-emerald-700 font-extrabold text-xs tracking-wider uppercase border-b border-emerald-100/50 pb-2">
                        Service Includes
                      </h3>
                      <ul className="space-y-2">
                        {serviceIncludes.map((note, index) => (
                          <li key={index} className="flex items-start gap-2 text-xs text-gray-600 leading-relaxed">
                            <MdCheck className="text-emerald-600 mt-0.5 shrink-0" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Service Excludes */}
                  {serviceExcludes.length > 0 && (
                    <div className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100 space-y-3">
                      <h3 className="text-red-700 font-extrabold text-xs tracking-wider uppercase border-b border-red-100/50 pb-2">
                        Service Excludes
                      </h3>
                      <ul className="space-y-2">
                        {serviceExcludes.map((item, index) => (
                          <li key={index} className="flex items-start gap-2 text-xs text-gray-600 leading-relaxed">
                            <span className="text-red-500 font-bold shrink-0 mt-0.5">x</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

            </section>
          )}

          {activeTab === 'Specifications' && (
            <section aria-labelledby="tech-specs-heading" className="bg-surface rounded-2xl border border-gray-100 p-6 shadow-sm space-y-6">
              <div className="grid md:grid-cols-2 gap-8">
                {/* Left Column: Tech Specs */}
                <div className="space-y-4">
                  <h2 id="tech-specs-heading" className="text-base md:text-lg font-bold text-secondary border-l-4 border-primary pl-3 flex items-center gap-2">
                    <WrenchIcon className="w-5 h-5 text-primary" />
                    Technical Details
                  </h2>
                  <div className="divide-y divide-gray-100 text-sm">
                    <div className="grid grid-cols-2 py-3">
                      <span className="text-gray-500 font-medium">Estimated Duration</span>
                      <span className="text-secondary font-semibold">{formatDuration(service.duration)}</span>
                    </div>
                    <div className="grid grid-cols-2 py-3">
                      <span className="text-gray-500 font-medium">Category</span>
                      <span className="text-secondary font-semibold">{categoryName}</span>
                    </div>
                    <div className="grid grid-cols-2 py-3">
                      <span className="text-gray-500 font-medium">Availability</span>
                      <span className={`font-semibold ${service.isActive ? 'text-primary' : 'text-red-500'}`}>
                        {service.isActive ? 'Ready for Booking' : 'Not Available'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Column: FAQ */}
                {service.faqs && service.faqs.length > 0 ? (
                  <section aria-labelledby="faq-heading" className="space-y-4">
                    <h2 id="faq-heading" className="text-base md:text-lg font-bold text-secondary border-l-4 border-primary pl-3 flex items-center gap-2">
                      <MdHelpOutline className="w-5 h-5 text-primary" />
                      Frequently Asked Questions
                    </h2>
                    <div className="space-y-3">
                      {service.faqs.map((faq, index) => (
                        <div
                          key={index}
                          className="border border-gray-100 rounded-xl p-3 hover:border-primary/20 transition-all cursor-pointer group"
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleAccordion(index)}
                          onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleAccordion(index); } }}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs md:text-sm font-semibold text-secondary group-hover:text-primary transition-colors">
                              {faq.question}
                            </span>
                            <ChevronDownIcon className={`w-3.5 h-3.5 text-gray-400 transition-transform ${openAccordion === index ? 'rotate-180' : ''}`} />
                          </div>
                          {openAccordion === index && (
                            <p className="mt-2 text-xs text-gray-500 leading-relaxed animate-fade-in">
                              {faq.answer}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : (
                  <div className="hidden md:block" />
                )}
              </div>

              {/* Tools & Materials and Prerequisites */}
              {((materialsUsed && materialsUsed.length > 0) || prerequisites.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-gray-100">
                  {/* Tools & Materials */}
                  {materialsUsed && materialsUsed.length > 0 && (
                    <div className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100 space-y-3">
                      <h3 className="text-sky-700 font-extrabold text-xs tracking-wider uppercase border-b border-sky-100/50 pb-2">
                        Tools & Materials Used
                      </h3>
                      <ul className="space-y-2">
                        {materialsUsed.map((item, index) => (
                          <li key={index} className="flex items-start gap-2 text-xs text-gray-600 leading-relaxed">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 mt-1.5 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Prerequisites */}
                  {prerequisites.length > 0 && (
                    <div className="bg-purple-50/50 p-5 rounded-2xl border border-purple-100 space-y-3">
                      <h3 className="text-purple-700 font-extrabold text-xs tracking-wider uppercase border-b border-purple-100/50 pb-2">
                        Prerequisites
                      </h3>
                      <ul className="space-y-2">
                        {prerequisites.map((item, index) => (
                          <li key={index} className="flex items-start gap-2 text-xs text-gray-600 leading-relaxed">
                            <MdCheck className="text-purple-600 mt-0.5 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {activeTab === 'Reviews' && (
            <section aria-labelledby="customer-reviews-heading" className="space-y-6">
              <h2 id="customer-reviews-heading" className="sr-only">Customer Reviews</h2>
              <div className="bg-surface rounded-2xl border border-gray-100 p-6 shadow-sm flex flex-col md:flex-row gap-8">
                {/* Left Side: Global Score */}
                <div className="text-center md:text-left min-w-[120px]">
                  <div className="text-4xl md:text-5xl font-extrabold text-secondary mb-1">{service.averageRating?.toFixed(1) || '0.0'}</div>
                  <div className="flex justify-center md:justify-start items-center gap-0.5 mb-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <MdStar key={star} className={`w-4 h-4 ${star <= (service.averageRating || 0) ? 'text-yellow-400' : 'text-gray-200'}`} />
                    ))}
                  </div>
                  <div className="text-gray-400 text-[10px] font-bold uppercase tracking-wider">{service.ratingCount || 0} Reviews</div>
                </div>

                {/* Right Side: Progress Bars AND Comments Grid */}
                <div className="flex-1 w-full flex flex-col xl:flex-row gap-8">
                  {/* Progress Bars */}
                  <div className="w-full xl:w-1/3 space-y-2">
                    {[5, 4, 3, 2, 1].map((rating) => {
                      const count = ratingDistribution[rating];
                      const percentage = service.ratingCount > 0 ? (count / service.ratingCount) * 100 : 0;
                      return (
                        <div key={rating} className="flex items-center gap-3">
                          <span className="text-xs font-semibold text-gray-500 w-5">{rating}★</span>
                          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full bg-yellow-400 rounded-full transition-all duration-1000 shadow-sm" style={{ width: `${percentage}%` }} />
                          </div>
                          <span className="text-[10px] font-bold text-gray-400 w-8 text-right">{percentage.toFixed(0)}%</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Comments Grid */}
                  <div className="flex-1">
                    {(() => {
                      const reviewsWithComments = service.feedback?.flatMap(review =>
                        (review.comment && review.comment.trim() !== "") ? [review] : []
                      ) || [];
                      
                      const visibleReviews = showAllReviews 
                        ? reviewsWithComments 
                        : reviewsWithComments.slice(0, 3);

                      return reviewsWithComments.length > 0 ? (
                        <div className="space-y-4">
                          <div 
                            className={`grid grid-cols-1 gap-4 ${showAllReviews ? 'max-h-[350px] overflow-y-auto pr-2 scrollbar-thin' : ''}`}
                            style={showAllReviews ? { scrollbarWidth: 'thin', scrollbarColor: 'rgba(13, 148, 136, 0.2) transparent' } : {}}
                          >
                            {visibleReviews.map((review, index) => (
                              <article key={index} className="bg-surface p-4 rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow group text-xs md:text-sm">
                                <div className="flex items-center gap-3 mb-3">
                                  <div className="w-8 h-8 bg-primary/10 text-primary rounded-lg flex items-center justify-center font-bold text-xs">
                                    {review.customer?.name?.[0]?.toUpperCase() || 'U'}
                                  </div>
                                  <div className="flex-1">
                                    <div className="font-bold text-secondary group-hover:text-primary transition-colors">{review.customer?.name || 'Verified Customer'}</div>
                                    <time dateTime={review.createdAt} className="text-[9px] uppercase font-black text-gray-400 tracking-wider block">
                                      {formatDate(review.createdAt)}
                                    </time>
                                  </div>
                                  <div className="flex gap-0.5">
                                    {[1, 2, 3, 4, 5].map(s => (
                                      <MdStar key={s} className={`w-3 h-3 ${s <= review.rating ? 'text-yellow-400' : 'text-gray-200'}`} />
                                    ))}
                                  </div>
                                </div>
                                <p className="text-gray-600 leading-relaxed italic border-l-2 border-gray-100 pl-3">
                                  {review.comment}
                                </p>
                              </article>
                            ))}
                          </div>
                          
                          {!showAllReviews && reviewsWithComments.length > 3 && (
                            <button
                              onClick={() => setShowAllReviews(true)}
                              className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 text-primary font-bold text-xs rounded-xl border border-gray-200 hover:border-primary/20 transition-all flex items-center justify-center gap-1 focus:outline-none"
                            >
                              See More Reviews ({reviewsWithComments.length - 3} more)
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="py-12 px-6 text-center bg-gradient-to-br from-gray-50 to-white rounded-2xl border border-dashed border-gray-200 shadow-inner flex flex-col items-center justify-center w-full">
                          <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mb-4 text-primary animate-pulse">
                            <ChatBubbleLeftEllipsisIcon className="w-8 h-8" />
                          </div>
                          <h4 className="text-secondary font-bold text-sm mb-1">No Reviews Yet</h4>
                          <p className="text-gray-400 text-xs max-w-[250px] leading-relaxed">
                            There are currently no review comments for this service. Book now and be the first to share your experience!
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Related Services Section */}
      <aside aria-label="Related Services" className="bg-gray-50/50 border-t border-gray-100 mt-2">
        <div className="max-w-[95%] mx-auto px-4 sm:px-6 lg:px-8">
          <RelatedServicesComponent
            services={relatedServices}
            categoryName={categoryName}
            categoryId={getCategoryId}
            activeSurcharges={activeSurcharges}
          />
        </div>
      </aside>
    </main>
  );
};

export default ServiceDetailPage;
