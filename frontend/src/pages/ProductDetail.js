import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation, useParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
    ShoppingCart,
    ChevronLeft,
    ChevronRight,
    Star,
    Loader2,
    Package,
    ChevronDown,
    X,
    Send,
    AlertTriangle,
    MessageSquare,
    ImageOff,
    Check,
    Heart,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { toast } from 'sonner';
import RelatedProducts from '../components/RelatedProducts';
import Breadcrumb from '../components/Breadcrumb';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ─── Constants ─────────────────────────────────────────────────────────────────

const TABS = [
    { key: 'description', label: 'Description' },
    { key: 'reviews', label: 'Customer Reviews' },
];

const SORT_OPTIONS = [
    { value: 'latest', label: 'Newest First' },
    { value: 'top', label: 'Top Rated' },
];

const REVIEWS_PER_PAGE = 5;

// ─── Helpers ───────────────────────────────────────────────────────────────────

const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
};

const calcAvg = (reviews) =>
    reviews.length
        ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
        : '0.0';

const calcDiscount = (original, current) =>
    Math.round(((original - current) / original) * 100);

const getImageUrl = (item) => {
    if (!item) return '';
    if (typeof item === 'string') return item.trim();
    if (typeof item === 'object' && typeof item.url === 'string') return item.url.trim();
    return '';
};

const optimizeCloudinaryUrl = (url, width = 1200) => {
    if (typeof url !== 'string' || !url) return '';
    if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
    if (url.includes('/image/upload/f_auto') || url.includes('/image/upload/q_auto')) return url;
    return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
};

// ─── JSON-LD Structured Data Helpers ───────────────────────────────────────────

const SITE_URL = 'https://www.khajurkart.com';
const ORG_ID = `${SITE_URL}/#organization`;

const stripHtmlForSchema = (text) =>
    String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const slugifyVariant = (label) =>
    String(label || 'default')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'default';

const collectProductSchemaImages = (product) => {
    const urls = [];
    const seen = new Set();

    const add = (raw) => {
        const u = getImageUrl(raw);
        if (!u) return;
        const abs = /^https?:\/\//i.test(u)
            ? u
            : `${SITE_URL}${u.startsWith('/') ? '' : '/'}${u}`;
        if (!seen.has(abs)) {
            seen.add(abs);
            urls.push(abs);
        }
    };

    add(product?.image);
    if (Array.isArray(product?.images)) {
        product.images.forEach(add);
    }
    return urls;
};

const getSchemaAvailability = (stockVal) =>
    Number(stockVal) > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock';

const buildProductStructuredData = (product, reviews = []) => {
    if (!product?.id || !product?.name) return null;

    const productUrl = `${SITE_URL}/product/${encodeURIComponent(product.id)}`;
    const images = collectProductSchemaImages(product);
    const description = stripHtmlForSchema(product.description);
    const sizes = Array.isArray(product.sizes) ? product.sizes : [];

    // Include aggregateRating and review ONLY when real customer reviews exist.
    const validReviews = (Array.isArray(reviews) ? reviews : []).filter(
        (r) => r && Number.isFinite(Number(r.rating)) && Number(r.rating) >= 1 && Number(r.rating) <= 5
    );

    const reviewFields = validReviews.length > 0
        ? {
            aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: Number(
                    (
                        validReviews.reduce((sum, r) => sum + Number(r.rating), 0) /
                        validReviews.length
                    ).toFixed(1)
                ),
                reviewCount: validReviews.length,
                bestRating: 5,
                worstRating: 1,
            },
            review: validReviews.slice(0, 10).map((r) => ({
                '@type': 'Review',
                author: {
                    '@type': 'Person',
                    name: r.user_name || 'Verified Customer',
                },
                ...(r.created_at ? { datePublished: new Date(r.created_at).toISOString().split('T')[0] } : {}),
                ...(r.comment ? { reviewBody: stripHtmlForSchema(r.comment) } : {}),
                reviewRating: {
                    '@type': 'Rating',
                    ratingValue: Number(r.rating),
                    bestRating: 5,
                    worstRating: 1,
                },
            })),
        }
        : {};

    const baseCommon = {
        name: product.name,
        ...(description ? { description } : {}),
        ...(images.length ? { image: images } : {}),
        brand: {
            '@type': 'Brand',
            name: 'KhajurKart',
        },
        ...(product.category ? { category: product.category } : {}),
    };

    // Multi-variant products use Schema.org ProductGroup + hasVariant.
    if (sizes.length > 1) {
        const isWeight = !product.variation_type || product.variation_type === 'weight';
        const variesBy = isWeight
            ? 'https://schema.org/weight'
            : 'https://schema.org/size';

        const hasVariant = sizes
            .filter((s) => s && (s.weight || s.label))
            .map((s) => {
                const label = String(s.weight || s.label).trim();
                const variantSlug = slugifyVariant(label);
                const variantStock = s.stock !== undefined && s.stock !== null ? s.stock : product.stock;
                const priceNum = Number(s.price ?? product.price ?? 0);

                return {
                    '@type': 'Product',
                    '@id': `${productUrl}#variant-${variantSlug}`,
                    name: `${product.name} - ${label}`,
                    sku: `${product.id}-${variantSlug}`,
                    ...(isWeight ? { weight: label } : { size: label }),
                    ...baseCommon,
                    offers: {
                        '@type': 'Offer',
                        url: productUrl,
                        priceCurrency: 'INR',
                        price: priceNum.toFixed(2),
                        availability: getSchemaAvailability(variantStock),
                        itemCondition: 'https://schema.org/NewCondition',
                        seller: { '@id': ORG_ID },
                    },
                };
            });

        return {
            '@context': 'https://schema.org',
            '@type': 'ProductGroup',
            '@id': `${productUrl}#product-group`,
            productGroupID: product.id,
            url: productUrl,
            variesBy,
            ...baseCommon,
            hasVariant,
            ...reviewFields,
        };
    }

    // Single-variant or standard product uses Schema.org Product + Offer.
    const singleSize = sizes[0];
    const priceNum = Number(singleSize?.price ?? product.price ?? 0);
    const stockVal =
        singleSize?.stock !== undefined && singleSize?.stock !== null
            ? singleSize.stock
            : product.stock;

    return {
        '@context': 'https://schema.org',
        '@type': 'Product',
        '@id': `${productUrl}#product`,
        sku: product.id,
        url: productUrl,
        ...baseCommon,
        offers: {
            '@type': 'Offer',
            url: productUrl,
            priceCurrency: 'INR',
            price: priceNum.toFixed(2),
            availability: getSchemaAvailability(stockVal),
            itemCondition: 'https://schema.org/NewCondition',
            seller: { '@id': ORG_ID },
        },
        ...reviewFields,
    };
};

const buildBreadcrumbStructuredData = (product) => {
    if (!product?.id || !product?.name) return null;

    const items = [
        {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${SITE_URL}/`,
        },
        {
            '@type': 'ListItem',
            position: 2,
            name: 'Products',
            item: `${SITE_URL}/products`,
        },
    ];

    if (product.category) {
        items.push({
            '@type': 'ListItem',
            position: items.length + 1,
            name: product.category,
            item: `${SITE_URL}/products?category=${encodeURIComponent(product.category)}`,
        });
    }

    items.push({
        '@type': 'ListItem',
        position: items.length + 1,
        name: product.name,
        item: `${SITE_URL}/product/${encodeURIComponent(product.id)}`,
    });

    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items,
    };
};

const upsertJsonLdScript = (id, data) => {
    let el = document.getElementById(id);
    if (!data) {
        if (el) el.remove();
        return;
    }
    if (!el) {
        el = document.createElement('script');
        el.type = 'application/ld+json';
        el.id = id;
        document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(data);
};

// ─── Shared UI ─────────────────────────────────────────────────────────────────

// ── Thin Section Divider ───────────────────────────────────────────────────────

const SectionDivider = () => (
    <div className="w-full h-px bg-khajur-border my-16" />
);

// ── Star Display ───────────────────────────────────────────────────────────────

const StarDisplay = ({ rating, size = 'sm', interactive = false, onChange }) => {
    const [hovered, setHovered] = useState(0);
    const sizes = { sm: 'w-4 h-4', md: 'w-5 h-5', lg: 'w-8 h-8' };
    const active = interactive ? hovered || rating : rating;

    return (
        <div className="flex items-center gap-0.5">
            {Array.from({ length: 5 }, (_, i) => (
                <Star
                    key={i}
                    className={`
            ${sizes[size]} transition-all
            ${i < active
                            ? 'text-khajur-gold fill-khajur-gold'
                            : 'text-khajur-dark/20 fill-transparent'
                        }
            ${interactive ? 'cursor-pointer hover:scale-110' : ''}
          `}
                    onClick={() => interactive && onChange?.(i + 1)}
                    onMouseEnter={() => interactive && setHovered(i + 1)}
                    onMouseLeave={() => interactive && setHovered(0)}
                />
            ))}
        </div>
    );
};

// ── Quantity Selector ──────────────────────────────────────────────────────────

const QuantitySelector = ({ quantity, stock, onChange }) => (
    <div className="flex items-center">
        <button
            onClick={() => onChange(Math.max(1, quantity - 1))}
            className="
        w-10 h-10 bg-khajur-cream hover:bg-khajur-border
        text-khajur-primary font-bold text-lg
        border border-khajur-border transition-colors
      "
            aria-label="Decrease quantity"
        >
            −
        </button>
        <span className="
      w-14 h-10 flex items-center justify-center
      text-sm font-medium text-khajur-primary
      border-y border-khajur-border
    ">
            {quantity}
        </span>
        <button
            onClick={() => onChange(Math.min(stock, quantity + 1))}
            className="
        w-10 h-10 bg-khajur-cream hover:bg-khajur-border
        text-khajur-primary font-bold text-lg
        border border-khajur-border transition-colors
      "
            aria-label="Increase quantity"
        >
            +
        </button>
    </div>
);

// ── Price Block ────────────────────────────────────────────────────────────────

const PriceBlock = ({ currentPrice, originalPrice }) => {
    const discount =
        originalPrice > currentPrice ? calcDiscount(originalPrice, currentPrice) : 0;

    return (
        <div className="mb-6">
            <span className="font-serif text-4xl font-bold text-khajur-gold">
                ₹{currentPrice}
            </span>
            {discount > 0 && (
                <div className="flex items-center gap-3 mt-1.5">
                    <span className="text-khajur-dark/40 line-through text-lg">
                        ₹{originalPrice}
                    </span>
                    <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5 rounded-sm">
                        {discount}% OFF
                    </span>
                </div>
            )}
        </div>
    );
};

// ─── Reviews Components ────────────────────────────────────────────────────────

// ── Rating Distribution ────────────────────────────────────────────────────────

const RatingDistribution = ({ reviews }) => {
    const total = reviews.length;

    return (
        <div className="space-y-2.5">
            {[5, 4, 3, 2, 1].map((star) => {
                const count = reviews.filter((r) => r.rating === star).length;
                const pct = total ? (count / total) * 100 : 0;

                return (
                    <div key={star} className="flex items-center gap-3">
                        <span className="w-3 text-xs font-medium text-khajur-dark/60 flex-shrink-0">
                            {star}
                        </span>
                        <Star className="w-3 h-3 text-khajur-gold fill-khajur-gold flex-shrink-0" />
                        <div className="flex-1 h-1.5 bg-khajur-border rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-khajur-primary to-khajur-gold rounded-full transition-all duration-700"
                                style={{ width: `${pct}%` }}
                            />
                        </div>
                        <span className="w-5 text-xs text-khajur-dark/50 text-right flex-shrink-0">
                            {count}
                        </span>
                    </div>
                );
            })}
        </div>
    );
};

// ── Review Card ────────────────────────────────────────────────────────────────

const ReviewCard = ({ review }) => (
    <div className="py-6 border-b border-khajur-border last:border-0">
        <div className="flex items-start gap-4">

            {/* Avatar */}
            <div className="w-9 h-9 flex-shrink-0 bg-khajur-primary flex items-center justify-center">
                <span className="text-khajur-cream text-sm font-bold uppercase">
                    {review.user_name?.charAt(0) ?? '?'}
                </span>
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-khajur-primary">
                            {review.user_name ?? 'Anonymous'}
                        </p>
                        <span className="text-khajur-dark/20">·</span>
                        <p className="text-xs text-khajur-dark/40">
                            {formatDate(review.created_at)}
                        </p>
                    </div>
                    <StarDisplay rating={review.rating} size="sm" />
                </div>

                {review.title && (
                    <p className="text-sm font-semibold text-khajur-dark mb-1">
                        {review.title}
                    </p>
                )}
                {review.comment && (
                    <p className="text-sm text-khajur-dark/70 leading-relaxed">
                        {review.comment}
                    </p>
                )}
            </div>
        </div>
    </div>
);

// ── Inline Review Form ─────────────────────────────────────────────────────────

const ReviewForm = ({ onClose, onSubmit, submitting, formState, setFormState }) => {
    const update = (field, value) =>
        setFormState((prev) => ({ ...prev, [field]: value }));

    return (
        <div id="review-form" className="mt-10 border border-khajur-border bg-white">

            {/* Header */}
            <div className="flex items-center justify-between px-7 py-5 border-b border-khajur-border bg-khajur-cream">
                <div>
                    <p className="text-xs uppercase tracking-widest text-khajur-gold mb-0.5">
                        Leave a Review
                    </p>
                    <h3 className="font-serif text-xl font-medium text-khajur-primary">
                        Share Your Experience
                    </h3>
                </div>
                <button
                    onClick={onClose}
                    className="text-khajur-dark/40 hover:text-khajur-primary transition-colors"
                    aria-label="Close review form"
                >
                    <X className="w-5 h-5" />
                </button>
            </div>

            {/* Body */}
            <form onSubmit={onSubmit} className="px-7 py-6 space-y-5">

                {/* Star Picker */}
                <div>
                    <label className="text-xs font-medium uppercase tracking-wide text-khajur-dark/50 mb-2 block">
                        Your Rating <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-2">
                        <StarDisplay
                            rating={formState.rating}
                            size="lg"
                            interactive
                            onChange={(r) => update('rating', r)}
                        />
                        <span className="text-sm text-khajur-dark/40 ml-1">
                            {formState.rating} / 5
                        </span>
                    </div>
                </div>

                {/* Name */}
                <div>
                    <label className="text-xs font-medium uppercase tracking-wide text-khajur-dark/50 mb-1.5 block">
                        Your Name <span className="text-red-500">*</span>
                    </label>
                    <input
                        type="text"
                        required
                        value={formState.name}
                        onChange={(e) => update('name', e.target.value)}
                        placeholder="e.g. Priya Sharma"
                        className="
              w-full border border-khajur-border px-4 py-2.5 text-sm
              text-khajur-primary placeholder:text-khajur-dark/30 bg-white
              focus:outline-none focus:border-khajur-gold transition-colors
            "
                    />
                </div>

                {/* Title */}
                <div>
                    <label className="text-xs font-medium uppercase tracking-wide text-khajur-dark/50 mb-1.5 block">
                        Review Title
                    </label>
                    <input
                        type="text"
                        value={formState.title}
                        onChange={(e) => update('title', e.target.value)}
                        placeholder="Summarise your experience…"
                        className="
              w-full border border-khajur-border px-4 py-2.5 text-sm
              text-khajur-primary placeholder:text-khajur-dark/30 bg-white
              focus:outline-none focus:border-khajur-gold transition-colors
            "
                    />
                </div>

                {/* Comment */}
                <div>
                    <label className="text-xs font-medium uppercase tracking-wide text-khajur-dark/50 mb-1.5 block">
                        Your Review
                    </label>
                    <textarea
                        value={formState.comment}
                        onChange={(e) => update('comment', e.target.value)}
                        placeholder="What did you like or dislike? How was the quality?"
                        rows={4}
                        className="
              w-full border border-khajur-border px-4 py-2.5 text-sm
              text-khajur-primary placeholder:text-khajur-dark/30 bg-white
              focus:outline-none focus:border-khajur-gold transition-colors resize-none
            "
                    />
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-1">
                    <button
                        type="submit"
                        disabled={submitting}
                        className="
              flex-1 flex items-center justify-center gap-2
              bg-khajur-primary text-khajur-cream hover:bg-khajur-primary/90
              py-3 text-xs font-bold uppercase tracking-widest
              transition-colors disabled:opacity-50 disabled:cursor-not-allowed
            "
                    >
                        {submitting
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <Send className="w-4 h-4" />
                        }
                        {submitting ? 'Submitting…' : 'Submit Review'}
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="
              px-5 py-3 border border-khajur-border text-khajur-dark/60
              hover:bg-khajur-cream text-xs font-bold uppercase tracking-widest
              transition-colors
            "
                    >
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    );
};

// ── Reviews Section ────────────────────────────────────────────────────────────

const ReviewsSection = ({ productId, reviews, onRefresh }) => {
    const [filterRating, setFilterRating] = useState(0);
    const [sortType, setSortType] = useState('latest');
    const [visibleCount, setVisibleCount] = useState(REVIEWS_PER_PAGE);
    const [showForm, setShowForm] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [formState, setFormState] = useState({
        name: '', title: '', comment: '', rating: 5,
    });

    const avg = calcAvg(reviews);

    const processedReviews = useMemo(() =>
        [...reviews]
            .filter((r) => (filterRating ? r.rating === filterRating : true))
            .sort((a, b) =>
                sortType === 'latest'
                    ? new Date(b.created_at) - new Date(a.created_at)
                    : b.rating - a.rating
            ),
        [reviews, filterRating, sortType]
    );

    const visible = processedReviews.slice(0, visibleCount);
    const hasMore = visibleCount < processedReviews.length;

    const handleFilterChange = (val) => {
        setFilterRating(val);
        setVisibleCount(REVIEWS_PER_PAGE);
    };

    const handleSortChange = (val) => {
        setSortType(val);
        setVisibleCount(REVIEWS_PER_PAGE);
    };

    const handleShowForm = () => {
        setShowForm(true);
        setTimeout(() =>
            document.getElementById('review-form')
                ?.scrollIntoView({ behavior: 'smooth' }), 100
        );
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!formState.name.trim()) {
            toast.error('Please enter your name.');
            return;
        }
        setSubmitting(true);
        try {
            await axios.post(`${API}/reviews`, {
                id: Date.now().toString(),
                product_id: productId,
                user_name: formState.name.trim(),
                title: formState.title.trim(),
                rating: formState.rating,
                comment: formState.comment.trim(),
                created_at: new Date().toISOString(),
            });
            toast.success('Review submitted — thank you!');
            setFormState({ name: '', title: '', comment: '', rating: 5 });
            setShowForm(false);
            onRefresh();
        } catch {
            toast.error('Failed to submit review. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="w-full text-left">

            {/* Section Title */}
            <div className="text-center mb-10">
                <p className="text-xs uppercase tracking-widest text-khajur-gold mb-1">
                    What customers say
                </p>
                <h2 className="font-serif text-3xl font-medium text-khajur-primary">
                    Customer Reviews
                </h2>
            </div>

            {/* Summary Panel */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-center bg-khajur-cream border border-khajur-border p-8 mb-10">

                {/* Average Score */}
                <div className="text-center md:text-left">
                    <p className="font-serif text-8xl font-bold text-khajur-primary leading-none mb-3">
                        {avg}
                    </p>
                    <StarDisplay rating={Math.round(parseFloat(avg))} size="md" />
                    <p className="text-sm text-khajur-dark/50 mt-2">
                        {reviews.length > 0
                            ? `Based on ${reviews.length} review${reviews.length !== 1 ? 's' : ''}`
                            : 'No reviews yet'}
                    </p>
                </div>

                {/* Distribution */}
                <RatingDistribution reviews={reviews} />

                {/* Write Review CTA */}
                <div className="flex justify-center md:justify-end">
                    <button
                        onClick={handleShowForm}
                        className="
              flex items-center gap-2
              bg-khajur-primary text-khajur-cream hover:bg-khajur-primary/90
              px-7 py-3.5 text-xs font-bold uppercase tracking-widest
              transition-colors
            "
                    >
                        <MessageSquare className="w-4 h-4" />
                        Write a Review
                    </button>
                </div>
            </div>

            {/* Filter & Sort Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">

                {/* Rating Filter Chips */}
                <div className="flex flex-wrap gap-2">
                    <button
                        onClick={() => handleFilterChange(0)}
                        className={`
              px-3.5 py-1.5 text-xs font-semibold border transition-colors
              ${filterRating === 0
                                ? 'bg-khajur-primary text-khajur-cream border-khajur-primary'
                                : 'border-khajur-border text-khajur-dark/60 hover:border-khajur-gold bg-white'
                            }
            `}
                    >
                        All
                    </button>
                    {[5, 4, 3, 2, 1].map((star) => (
                        <button
                            key={star}
                            onClick={() => handleFilterChange(star)}
                            className={`
                flex items-center gap-1 px-3.5 py-1.5
                text-xs font-semibold border transition-colors
                ${filterRating === star
                                    ? 'bg-khajur-primary text-khajur-cream border-khajur-primary'
                                    : 'border-khajur-border text-khajur-dark/60 hover:border-khajur-gold bg-white'
                                }
              `}
                        >
                            {star}
                            <Star className="w-3 h-3 fill-current" />
                        </button>
                    ))}
                </div>

                {/* Sort Dropdown */}
                <div className="relative">
                    <select
                        value={sortType}
                        onChange={(e) => handleSortChange(e.target.value)}
                        className="
              appearance-none pl-3 pr-8 py-2 text-xs border border-khajur-border
              text-khajur-primary bg-white focus:outline-none focus:border-khajur-gold
              cursor-pointer transition-colors
            "
                    >
                        {SORT_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-khajur-dark/40 pointer-events-none" />
                </div>
            </div>

            {/* Results Count */}
            <p className="text-xs text-khajur-dark/40 mb-5">
                Showing{' '}
                <span className="font-medium text-khajur-primary">{visible.length}</span> of{' '}
                <span className="font-medium text-khajur-primary">{processedReviews.length}</span>{' '}
                review{processedReviews.length !== 1 ? 's' : ''}
            </p>

            {/* Review List */}
            {visible.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 border border-khajur-border bg-khajur-cream">
                    <MessageSquare className="w-10 h-10 mb-3 text-khajur-dark/20" />
                    <p className="text-sm font-medium text-khajur-dark/50 mb-1">
                        {filterRating
                            ? `No ${filterRating}-star reviews yet.`
                            : 'No reviews yet.'}
                    </p>
                    {!filterRating && (
                        <button
                            onClick={handleShowForm}
                            className="mt-2 text-xs underline underline-offset-2 text-khajur-gold hover:text-khajur-primary transition-colors"
                        >
                            Be the first to write one
                        </button>
                    )}
                </div>
            ) : (
                <div className="border border-khajur-border bg-white px-6">
                    {visible.map((review) => (
                        <ReviewCard key={review.id} review={review} />
                    ))}
                </div>
            )}

            {/* Load More */}
            {hasMore && (
                <div className="text-center mt-8">
                    <button
                        onClick={() => setVisibleCount((c) => c + REVIEWS_PER_PAGE)}
                        className="
              px-8 py-2.5 border border-khajur-border text-khajur-primary
              hover:bg-khajur-primary hover:text-khajur-cream hover:border-khajur-primary
              text-xs font-bold uppercase tracking-widest transition-colors
            "
                    >
                        Load More Reviews
                    </button>
                </div>
            )}

            {/* Inline Review Form */}
            {showForm && (
                <ReviewForm
                    onClose={() => setShowForm(false)}
                    onSubmit={handleSubmit}
                    submitting={submitting}
                    formState={formState}
                    setFormState={setFormState}
                />
            )}
        </div>
    );
};

// ─── Product Image Gallery ─────────────────────────────────────────────────────

const ProductImageGallery = ({ product }) => {
    const galleryImages = useMemo(() => {
        const list = [];
        const seen = new Set();

        const primary = getImageUrl(product?.image);
        if (primary) {
            seen.add(primary);
            list.push(primary);
        }

        if (Array.isArray(product?.images)) {
            for (const item of product.images) {
                const url = getImageUrl(item);
                if (url && !seen.has(url)) {
                    seen.add(url);
                    list.push(url);
                }
            }
        }

        return list;
    }, [product?.image, product?.images]);

    const [activeIndex, setActiveIndex] = useState(0);
    const [failedUrls, setFailedUrls] = useState({});
    const [fadeIn, setFadeIn] = useState(true);

    useEffect(() => {
        setActiveIndex(0);
        setFailedUrls({});
    }, [product?.id]);

    const total = galleryImages.length;
    const safeIndex = total > 0 ? Math.min(activeIndex, total - 1) : 0;
    const currentUrl = galleryImages[safeIndex] || '';
    const optimizedMainUrl = optimizeCloudinaryUrl(currentUrl, 1200);

    const selectIndex = useCallback((nextIdx) => {
        setFadeIn(false);
        setTimeout(() => {
            setActiveIndex(nextIdx);
            setFadeIn(true);
        }, 120);
    }, []);

    const handlePrev = useCallback(() => {
        if (total <= 1) return;
        selectIndex((safeIndex - 1 + total) % total);
    }, [safeIndex, total, selectIndex]);

    const handleNext = useCallback(() => {
        if (total <= 1) return;
        selectIndex((safeIndex + 1) % total);
    }, [safeIndex, total, selectIndex]);

    return (
        <div className="space-y-4" data-testid="product-image-gallery">
            {/* Main Image Container */}
            <div
                className="relative bg-khajur-cream flex items-center justify-center p-6 sm:p-10 border border-khajur-border overflow-hidden group min-h-[300px] sm:min-h-[420px]"
                style={{ borderRadius: '16px' }}
            >
                {!currentUrl || failedUrls[currentUrl] ? (
                    <div className="flex flex-col items-center gap-3 text-khajur-dark/25 py-12">
                        <ImageOff className="w-16 h-16" />
                        <p className="text-sm">Image unavailable</p>
                    </div>
                ) : (
                    <img
                        key={currentUrl}
                        src={optimizedMainUrl}
                        alt={`${product.name} — view ${safeIndex + 1}`}
                        onError={() =>
                            setFailedUrls((prev) => ({ ...prev, [currentUrl]: true }))
                        }
                        className={`w-full max-h-[460px] object-contain transition-all duration-300 ${
                            fadeIn ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.98]'
                        }`}
                        data-testid="gallery-main-image"
                    />
                )}

                {/* Previous / Next Navigation Arrows */}
                {total > 1 && (
                    <>
                        <button
                            type="button"
                            onClick={handlePrev}
                            className="
                                absolute left-3 top-1/2 -translate-y-1/2
                                w-9 h-9 sm:w-10 sm:h-10 bg-white/90 hover:bg-white
                                border border-khajur-border text-khajur-primary hover:text-khajur-gold
                                flex items-center justify-center shadow-md
                                transition-all sm:opacity-80 sm:group-hover:opacity-100
                            "
                            style={{ borderRadius: '999px' }}
                            aria-label="Previous image"
                            data-testid="gallery-prev-button"
                        >
                            <ChevronLeft className="w-5 h-5" />
                        </button>

                        <button
                            type="button"
                            onClick={handleNext}
                            className="
                                absolute right-3 top-1/2 -translate-y-1/2
                                w-9 h-9 sm:w-10 sm:h-10 bg-white/90 hover:bg-white
                                border border-khajur-border text-khajur-primary hover:text-khajur-gold
                                flex items-center justify-center shadow-md
                                transition-all sm:opacity-80 sm:group-hover:opacity-100
                            "
                            style={{ borderRadius: '999px' }}
                            aria-label="Next image"
                            data-testid="gallery-next-button"
                        >
                            <ChevronRight className="w-5 h-5" />
                        </button>

                        {/* Counter Pill */}
                        <span
                            className="
                                absolute bottom-3 right-3 px-2.5 py-1
                                bg-khajur-primary/85 text-khajur-cream
                                text-[11px] font-semibold tracking-wide backdrop-blur-sm
                            "
                            style={{ borderRadius: '999px' }}
                        >
                            {safeIndex + 1} / {total}
                        </span>
                    </>
                )}
            </div>

            {/* Clickable Thumbnails */}
            {total > 1 && (
                <div
                    className="flex items-center gap-2.5 overflow-x-auto pb-1 sm:flex-wrap"
                    data-testid="gallery-thumbnails"
                >
                    {galleryImages.map((url, index) => {
                        const isActive = index === safeIndex;
                        return (
                            <button
                                key={`${url}-${index}`}
                                type="button"
                                onClick={() => index !== safeIndex && selectIndex(index)}
                                className={`
                                    relative w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 overflow-hidden
                                    bg-khajur-cream transition-all duration-200
                                    ${isActive
                                        ? 'border-2 border-khajur-gold ring-2 ring-khajur-gold/25 opacity-100 shadow-sm'
                                        : 'border border-khajur-border opacity-65 hover:opacity-100 hover:border-khajur-gold/60'
                                    }
                                `}
                                style={{ borderRadius: '10px' }}
                                aria-label={`View image ${index + 1} of ${total}`}
                                aria-current={isActive ? 'true' : undefined}
                                data-testid={`gallery-thumb-${index}`}
                            >
                                <img
                                    src={optimizeCloudinaryUrl(url, 300)}
                                    alt={`${product.name} thumbnail ${index + 1}`}
                                    className="w-full h-full object-cover"
                                    onError={(e) => { e.currentTarget.style.opacity = '0.25'; }}
                                />
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

const WISHLIST_STORAGE_KEY = 'khajurkart_wishlist';

const readWishlist = () => {
    try {
        const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const writeWishlist = (items) => {
    try {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(items));
        window.dispatchEvent(new CustomEvent('khajurkart:wishlist-updated', { detail: items }));
    } catch {
        // ignore storage quota errors
    }
};

const ProductDetailSkeleton = () => (
    <div className="min-h-screen py-20 bg-white" role="status" aria-label="Loading product details">
        <div className="max-w-7xl mx-auto px-6 md:px-12">
            <div className="h-4 w-32 rounded kk-skeleton mb-6" />
            <div className="h-4 w-64 rounded kk-skeleton mb-10" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mb-12">
                <div className="space-y-4">
                    <div className="h-[340px] sm:h-[440px] w-full rounded-2xl kk-skeleton" />
                    <div className="flex gap-2.5">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl kk-skeleton" />
                        ))}
                    </div>
                </div>
                <div className="space-y-5 pt-2">
                    <div className="h-3 w-20 rounded kk-skeleton" />
                    <div className="h-10 w-3/4 rounded kk-skeleton" />
                    <div className="h-4 w-36 rounded kk-skeleton" />
                    <div className="h-9 w-40 rounded kk-skeleton" />
                    <div className="h-4 w-32 rounded kk-skeleton" />
                    <div className="flex gap-2 pt-2">
                        {[0, 1, 2].map((i) => (
                            <div key={i} className="h-10 w-20 rounded kk-skeleton" />
                        ))}
                    </div>
                    <div className="h-10 w-36 rounded kk-skeleton" />
                    <div className="flex gap-3 pt-2">
                        <div className="h-12 flex-1 rounded kk-skeleton" />
                        <div className="h-12 flex-1 rounded kk-skeleton" />
                        <div className="h-12 w-12 rounded kk-skeleton" />
                    </div>
                </div>
            </div>
        </div>
    </div>
);

const DetailLiquidHeart = ({ product, currentPrice }) => {
    const productId = product.id ?? product._id;
    const [wishlisted, setWishlisted] = useState(() =>
        readWishlist().some((item) => (item.id ?? item) === productId)
    );
    const [animating, setAnimating] = useState(false);

    useEffect(() => {
        const sync = () => {
            setWishlisted(readWishlist().some((item) => (item.id ?? item) === productId));
        };
        window.addEventListener('khajurkart:wishlist-updated', sync);
        window.addEventListener('storage', sync);
        return () => {
            window.removeEventListener('khajurkart:wishlist-updated', sync);
            window.removeEventListener('storage', sync);
        };
    }, [productId]);

    const handleToggle = () => {
        const current = readWishlist();
        const exists = current.some((item) => (item.id ?? item) === productId);
        let next;
        if (exists) {
            next = current.filter((item) => (item.id ?? item) !== productId);
            setWishlisted(false);
            toast.info(`Removed ${product.name} from wishlist`);
        } else {
            next = [
                ...current.filter((item) => (item.id ?? item) !== productId),
                {
                    id: productId,
                    name: product.name,
                    image: getImageUrl(product.image) || getImageUrl(product.images?.[0]),
                    price: Number(currentPrice || product.price || 0),
                    category: product.category ?? '',
                },
            ];
            setWishlisted(true);
            setAnimating(true);
            setTimeout(() => setAnimating(false), 580);
            toast.success(`${product.name} saved to wishlist`);
        }
        writeWishlist(next);
    };

    return (
        <button
            type="button"
            onClick={handleToggle}
            aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            aria-pressed={wishlisted}
            data-testid="detail-wishlist-button"
            className={`
                relative flex items-center justify-center w-12 h-12 sm:w-14 sm:h-auto flex-shrink-0
                border transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-khajur-gold
                ${wishlisted
                    ? 'bg-rose-50 border-rose-200 text-rose-500'
                    : 'bg-white border-khajur-border text-khajur-primary/60 hover:text-rose-500 hover:border-rose-200'
                }
            `}
        >
            {animating && (
                <span
                    aria-hidden="true"
                    className="kk-heart-ring absolute inset-0 border-2 border-rose-400 pointer-events-none"
                />
            )}
            <Heart
                className={`w-5 h-5 transition-all duration-300 ${
                    wishlisted ? 'fill-rose-500 text-rose-500' : 'fill-transparent'
                } ${animating ? 'kk-heart-pop' : ''}`}
            />
        </button>
    );
};

const DetailTabBar = ({ tabs, activeTab, onChange, reviewCount }) => {
    const containerRef = useRef(null);
    const btnRefs = useRef({});
    const [pillStyle, setPillStyle] = useState({ opacity: 0, width: 0, transform: 'translateX(0px)' });

    const updatePill = useCallback(() => {
        const activeBtn = btnRefs.current[activeTab];
        if (!activeBtn) return;
        setPillStyle({
            opacity: 1,
            width: activeBtn.offsetWidth,
            height: activeBtn.offsetHeight,
            transform: `translateX(${activeBtn.offsetLeft}px)`,
        });
    }, [activeTab]);

    useEffect(() => {
        updatePill();
        window.addEventListener('resize', updatePill);
        return () => window.removeEventListener('resize', updatePill);
    }, [updatePill, reviewCount]);

    return (
        <div className="mb-8 overflow-x-auto">
            <div
                ref={containerRef}
                role="tablist"
                className="relative inline-flex items-center p-1 bg-khajur-cream border border-khajur-border rounded-full"
            >
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1 left-0 rounded-full bg-khajur-primary shadow-sm transition-all duration-300 ease-out"
                    style={pillStyle}
                />
                {tabs.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            ref={(el) => { btnRefs.current[tab.key] = el; }}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => onChange(tab.key)}
                            className={`
                                relative z-10 px-6 py-2.5 text-sm font-medium rounded-full transition-colors duration-200 whitespace-nowrap
                                ${isActive
                                    ? 'text-khajur-cream'
                                    : 'text-khajur-primary/70 hover:text-khajur-primary'
                                }
                            `}
                        >
                            {tab.label}
                            {tab.key === 'reviews' && reviewCount > 0 && (
                                <span
                                    className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${
                                        isActive
                                            ? 'bg-khajur-gold text-khajur-primary'
                                            : 'bg-khajur-gold/20 text-khajur-primary'
                                    }`}
                                >
                                    {reviewCount}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

// ─── Main Component ────────────────────────────────────────────────────────────

const ProductDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { addToCart } = useCart();

    const category = new URLSearchParams(location.search).get('category');

    const [product, setProduct] = useState(null);
    const [products, setProducts] = useState([]);
    const [reviews, setReviews] = useState([]);
    const [selectedSize, setSelectedSize] = useState('');
    const [quantity, setQuantity] = useState(1);
    const [activeTab, setActiveTab] = useState('description');
    const [loading, setLoading] = useState(true);
    const [cartBtnState, setCartBtnState] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
    const [buyBtnState, setBuyBtnState] = useState('idle');

    // ── Data Fetching ──────────────────────────────────────────────────────────

    const fetchProduct = useCallback(async () => {
        try {
            const { data } = await axios.get(`${API}/products/${id}`);
            setProduct(data);
        } catch {
            toast.error('Failed to load product.');
        } finally {
            setLoading(false);
        }
    }, [id]);

    const fetchReviews = useCallback(async () => {
        try {
            const { data } = await axios.get(`${API}/reviews/${id}`);
            setReviews(data);
        } catch { /* non-critical */ }
    }, [id]);

    const fetchAllProducts = useCallback(async () => {
        try {
            const { data } = await axios.get(`${API}/products`);
            setProducts(data);
        } catch { /* non-critical */ }
    }, []);

    useEffect(() => {
        fetchProduct();
        fetchReviews();
        fetchAllProducts();
    }, [fetchProduct, fetchReviews, fetchAllProducts]);

    // Auto-select first size
    useEffect(() => {
        if (product?.sizes?.length && !selectedSize) {
            setSelectedSize(product.sizes[0].weight);
        }
    }, [product, selectedSize]);

    // Update document title
    useEffect(() => {
        if (product?.name) {
            document.title = `${product.name} — KhajurKart`;
        }
        return () => {
            document.title = 'KhajurKart — Premium Dates, Dry Fruits & Spices';
        };
    }, [product]);

    // ── Derived Pricing ────────────────────────────────────────────────────────

    const selectedSizeObj = useMemo(
        () => product?.sizes?.find((s) => s.weight.trim() === selectedSize.trim()),
        [product, selectedSize]
    );

    const currentPrice = selectedSizeObj?.price ?? product?.sizes?.[0]?.price ?? 0;
    const originalPrice = selectedSizeObj?.original_price ?? product?.price ?? currentPrice;

    // ── Handlers ───────────────────────────────────────────────────────────────

    const validateSize = () => {
        if (!selectedSize) {
            toast.error('Please select a weight option.');
            return false;
        }
        return true;
    };


    const handleAddToCart = async () => {
        if (!validateSize() || cartBtnState === 'loading') return;

        if (Number(product.stock) <= 0) {
            toast.error('This product is out of stock.');
            return;
        }

        setCartBtnState('loading');
        try {
            const success = await addToCart(
                product.id ?? product._id,
                quantity,
                selectedSize,
                {
                    ...product,
                    price: Number(currentPrice),
                }
            );

            if (success) {
                setCartBtnState('success');
                toast.success(`${product.name} added to cart!`);
                setTimeout(() => setCartBtnState('idle'), 1500);
            } else {
                setCartBtnState('error');
                setTimeout(() => setCartBtnState('idle'), 1200);
            }
        } catch {
            setCartBtnState('error');
            toast.error('Failed to add to cart.');
            setTimeout(() => setCartBtnState('idle'), 1200);
        }
    };

    const handleBuyNow = async () => {
        if (!validateSize() || buyBtnState === 'loading') return;

        if (Number(product.stock) <= 0) {
            toast.error('This product is out of stock.');
            return;
        }

        setBuyBtnState('loading');
        try {
            const success = await addToCart(
                product.id ?? product._id,
                quantity,
                selectedSize,
                {
                    ...product,
                    price: Number(currentPrice),
                }
            );

            if (success) {
                setBuyBtnState('success');
                navigate('/cart');
            } else {
                setBuyBtnState('idle');
            }
        } catch {
            setBuyBtnState('idle');
            toast.error('Failed to proceed to cart.');
        }
    };


    // ── Dynamic JSON-LD Structured Data ────────────────────────────────────────

    useEffect(() => {
        if (!product) return;

        upsertJsonLdScript(
            'khajurkart-product-jsonld',
            buildProductStructuredData(product, reviews)
        );
        upsertJsonLdScript(
            'khajurkart-breadcrumb-jsonld',
            buildBreadcrumbStructuredData(product)
        );

        return () => {
            upsertJsonLdScript('khajurkart-product-jsonld', null);
            upsertJsonLdScript('khajurkart-breadcrumb-jsonld', null);
        };
    }, [product, reviews]);

    // ── Breadcrumb Items ───────────────────────────────────────────────────────

    const breadcrumbItems = useMemo(() => {
        if (!product) return [];

        return [
            { label: 'Home', to: '/' },
            { label: 'Products', to: '/products' },
            ...(product.category
                ? [{ label: product.category, to: `/products?category=${encodeURIComponent(product.category)}` }]
                : []
            ),
            { label: product.name, to: '#' },
        ];
    }, [product]);

    // ── Render States ──────────────────────────────────────────────────────────

    if (loading) {
        return <ProductDetailSkeleton />;
    }

    if (!product) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-6">
                <AlertTriangle className="w-12 h-12 text-red-400" />
                <h1 className="font-serif text-2xl font-medium text-khajur-primary">
                    Product Not Found
                </h1>
                <p className="text-sm text-khajur-dark/50">
                    This product doesn't exist or has been removed.
                </p>
                <Link
                    to={`/products${category ? `?category=${category}` : ''}`}
                    className="text-khajur-gold underline underline-offset-2 text-sm"
                >
                    Back to Products
                </Link>
            </div>
        );
    }

    // ── Main Render ────────────────────────────────────────────────────────────

    return (
        <div className="min-h-screen py-20 bg-white" data-testid="product-detail-page">
            <div className="max-w-7xl mx-auto px-6 md:px-12">

                {/* Back Button */}
                <Link
                    to={`/products${category ? `?category=${category}` : ''}`}
                    className="inline-flex items-center gap-1 text-sm text-khajur-primary hover:text-khajur-gold transition-colors mb-6"
                >
                    <ChevronLeft className="w-4 h-4" />
                    Back to Products
                </Link>

                {/* Breadcrumb */}
                <div className="mb-10">
                    <Breadcrumb items={breadcrumbItems} />
                </div>

                {/* ── Product Hero ─────────────────────────────────────────────────── */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mb-6">

                    {/* Image Gallery */}
                    <ProductImageGallery product={product} />

                    {/* Info */}
                    <div className="flex flex-col">

                        {product.category && (
                            <p className="text-xs uppercase tracking-widest text-khajur-gold mb-2">
                                {product.category}
                            </p>
                        )}

                        <h1 className="font-serif text-4xl md:text-5xl font-medium text-khajur-primary mb-4 leading-tight">
                            {product.name}
                        </h1>

                        {/* Inline rating snippet */}
                        {reviews.length > 0 && (
                            <div className="flex items-center gap-2 mb-4">
                                <StarDisplay
                                    rating={Math.round(
                                        reviews.reduce((a, b) => a + b.rating, 0) / reviews.length
                                    )}
                                    size="sm"
                                />
                                <span className="text-xs text-khajur-dark/50">
                                    {calcAvg(reviews)}{' '}
                                    ({reviews.length} review{reviews.length !== 1 ? 's' : ''})
                                </span>
                            </div>
                        )}

                        {/* Price */}
                        <PriceBlock currentPrice={currentPrice} originalPrice={originalPrice} />

                        {/* Stock */}
                        <div className="flex items-center gap-2 mb-8">
                            <Package className="w-4 h-4 text-khajur-dark/30" />
                            <p className={`text-sm font-medium ${product.stock > 0 ? 'text-green-600' : 'text-red-500'}`}>
                                {product.stock > 0
                                    ? `In Stock (${product.stock} available)`
                                    : 'Out of Stock'}
                            </p>
                        </div>

                        {/* Size Selector */}
                        {product.sizes?.length > 0 && (
                            <div className="mb-7">
                                <label className="block text-sm font-semibold text-khajur-primary mb-3">
                                    Select Weight
                                </label>
                                <div className="flex flex-wrap gap-2">
                                    {product.sizes.map((size, i) => (
                                        <button
                                            key={i}
                                            onClick={() => setSelectedSize(size.weight)}
                                            className={`
                        px-5 py-2.5 text-sm font-medium border transition-all
                        ${selectedSize === size.weight
                                                    ? 'bg-khajur-primary text-khajur-cream border-khajur-primary shadow-md'
                                                    : 'bg-white text-khajur-primary border-khajur-border hover:border-khajur-gold'
                                                }
                      `}
                                        >
                                            {size.weight}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Quantity */}
                        <div className="mb-8">
                            <label className="block text-sm font-semibold text-khajur-primary mb-3">
                                Quantity
                            </label>
                            <QuantitySelector
                                quantity={quantity}
                                stock={product.stock}
                                onChange={setQuantity}
                            />
                        </div>

                        {/* CTA Buttons (Button to Progress + Liquid Heart) */}
                        <div className="flex items-stretch gap-3">
                            <div className="flex flex-1 flex-col sm:flex-row gap-3">
                                <button
                                    onClick={handleAddToCart}
                                    disabled={product.stock === 0 || cartBtnState === 'loading'}
                                    className={`
                  flex-1 flex items-center justify-center gap-2
                  px-8 py-4 text-xs font-bold uppercase tracking-widest
                  transition-all duration-300 border border-transparent
                  disabled:opacity-50 disabled:cursor-not-allowed
                  ${cartBtnState === 'success'
                                            ? 'bg-emerald-700 text-white'
                                            : cartBtnState === 'error'
                                                ? 'bg-red-600 text-white'
                                                : 'bg-khajur-primary text-khajur-cream hover:bg-khajur-primary/90 hover:border-khajur-gold'
                                        }
                `}
                                >
                                    {cartBtnState === 'loading' ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            Adding…
                                        </>
                                    ) : cartBtnState === 'success' ? (
                                        <>
                                            <Check className="w-4 h-4 kk-success-pop" />
                                            Added!
                                        </>
                                    ) : (
                                        <>
                                            <ShoppingCart className="w-4 h-4" />
                                            Add to Cart
                                        </>
                                    )}
                                </button>
                                <button
                                    onClick={handleBuyNow}
                                    disabled={product.stock === 0 || buyBtnState === 'loading'}
                                    className="
                  flex-1 flex items-center justify-center gap-2
                  bg-khajur-gold text-khajur-primary hover:bg-khajur-gold/90
                  px-8 py-4 text-xs font-bold uppercase tracking-widest
                  transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed
                "
                                >
                                    {buyBtnState === 'loading' ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            Preparing…
                                        </>
                                    ) : (
                                        'Buy Now'
                                    )}
                                </button>
                            </div>
                            <DetailLiquidHeart product={product} currentPrice={currentPrice} />
                        </div>
                    </div>
                </div>

                {/* ── Tabs (Tab Pill Glide) ────────────────────────────────────────── */}
                <div className="max-w-5xl mx-auto">

                    <DetailTabBar
                        tabs={TABS}
                        activeTab={activeTab}
                        onChange={setActiveTab}
                        reviewCount={reviews.length}
                    />

                    {/* Description Tab */}
                    {activeTab === 'description' && (
                        <div
                            className="
                prose prose-sm max-w-none text-khajur-dark/80 leading-8
                [&_h3]:font-serif [&_h3]:text-khajur-primary [&_h3]:text-xl
                [&_b]:font-semibold [&_strong]:font-semibold
              "
                            dangerouslySetInnerHTML={{ __html: product.description }}
                        />
                    )}

                    {/* Reviews Tab */}
                    {activeTab === 'reviews' && (
                        <ReviewsSection
                            productId={id}
                            reviews={reviews}
                            onRefresh={fetchReviews}
                        />
                    )}
                </div>

                {/* ── Single Thin Divider ───────────────────────────────────────────── */}
                <SectionDivider />

                {/* ── You May Also Like ─────────────────────────────────────────────── */}
                <RelatedProducts
                    products={products}
                    currentProduct={product}
                    type="related"
                />

                {/* ── Single Thin Divider ───────────────────────────────────────────── */}
                <SectionDivider />

                {/* ── Explore More ──────────────────────────────────────────────────── */}
                <RelatedProducts
                    products={products}
                    currentProduct={product}
                    type="explore"
                />

                {/* Bottom spacing */}
                <div className="h-16" />
            </div>
        </div>
    );
};

export default ProductDetail;
