import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, ImageOff, Loader2, Check, Heart } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { toast } from 'sonner';

// ─── Wishlist Persistence Helper (deduplicated) ────────────────────────────────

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

// ─── Helpers ───────────────────────────────────────────────────────────────────

const getPrimaryProductImage = (product) => {
    const first = product?.images?.[0];
    const url =
        (typeof first === 'string' ? first.trim() : first?.url?.trim()) ||
        (typeof product?.image === 'string' ? product.image.trim() : '');
    if (url.includes('res.cloudinary.com') && url.includes('/image/upload/') && !url.includes('/image/upload/f_auto')) {
        return url.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_600,c_limit/');
    }
    return url;
};

const calcDiscount = (product) => {
    if (product.discount && product.discount > 0) return product.discount;

    if (product.sizes?.length) {
        const discounts = product.sizes
            .filter((s) => s.original_price && s.original_price > s.price)
            .map((s) =>
                Math.round(((s.original_price - s.price) / s.original_price) * 100)
            );
        if (discounts.length) return Math.max(...discounts);
    }

    if (product.original_price && product.original_price > product.price) {
        return Math.round(
            ((product.original_price - product.price) / product.original_price) * 100
        );
    }

    return 0;
};

const getDisplayPrice = (product) => {
    if (product.sizes?.length) {
        const prices = product.sizes.map((s) => s.price).filter(Boolean);
        if (prices.length) return Math.min(...prices);
    }
    return product.price ?? null;
};

const stripHtml = (html) => html?.replace(/<[^>]*>/g, '') ?? '';

// ─── Discount Ribbon Badge ─────────────────────────────────────────────────────

const DiscountBadge = ({ discount }) => (
    <div className="absolute top-0 right-0 z-10 flex items-center pointer-events-none">
        <div
            style={{
                width: 0,
                height: 0,
                borderTop: '16px solid transparent',
                borderBottom: '16px solid transparent',
                borderRight: '12px solid #0f3d2e',
            }}
        />
        <div className="bg-khajur-primary text-khajur-gold pr-3 pl-1 h-8 flex items-center text-[10px] font-extrabold tracking-[0.12em] uppercase whitespace-nowrap">
            {discount}% OFF
        </div>
    </div>
);

// ─── Out of Stock Badge ────────────────────────────────────────────────────────

const OutOfStockBadge = () => (
    <div
        className="
      absolute top-3 left-0 z-10 pointer-events-none
      bg-khajur-primary text-khajur-cream
      px-3 py-1
      text-[10px] font-bold tracking-widest uppercase
    "
    >
        Sold Out
    </div>
);

// ─── Liquid Heart Wishlist Button ──────────────────────────────────────────────

const LiquidHeartButton = ({ product, className = '' }) => {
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

    const toggleWishlist = (e) => {
        e.preventDefault();
        e.stopPropagation();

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
                    image: getPrimaryProductImage(product),
                    price: getDisplayPrice(product),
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
            onClick={toggleWishlist}
            aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            aria-pressed={wishlisted}
            data-testid={`wishlist-btn-${productId}`}
            className={`
                relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9
                rounded-full bg-white/90 backdrop-blur-sm border shadow-sm
                transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-khajur-gold
                ${wishlisted
                    ? 'border-rose-200 text-rose-500'
                    : 'border-khajur-border text-khajur-primary/60 hover:text-rose-500 hover:border-rose-200'
                }
                ${className}
            `}
        >
            {animating && (
                <span
                    aria-hidden="true"
                    className="kk-heart-ring absolute inset-0 rounded-full border-2 border-rose-400 pointer-events-none"
                />
            )}
            <Heart
                className={`w-4 h-4 transition-all duration-300 ${
                    wishlisted ? 'fill-rose-500 text-rose-500' : 'fill-transparent'
                } ${animating ? 'kk-heart-pop' : ''}`}
            />
        </button>
    );
};

// ─── Main Component ────────────────────────────────────────────────────────────

const ProductCard = ({ product }) => {
    const { addToCart } = useCart();
    const [btnState, setBtnState] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
    const [imgError, setImgError] = useState(false);

    // ── Velocity Tilt State (desktop pointer only, respects reduced motion) ───
    const cardRef = useRef(null);
    const lastPointerRef = useRef({ x: 0, y: 0, t: 0 });
    const [tiltStyle, setTiltStyle] = useState({
        transform: 'perspective(900px) rotateX(0deg) rotateY(0deg)',
        transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
    });

    const canTilt = useCallback(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return false;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        return !reduced && finePointer;
    }, []);

    const handlePointerMove = (e) => {
        if (!canTilt() || !cardRef.current) return;
        const rect = cardRef.current.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;

        const now = performance.now();
        const dt = Math.max(16, now - (lastPointerRef.current.t || now));
        const vx = (e.clientX - lastPointerRef.current.x) / dt;
        const vy = (e.clientY - lastPointerRef.current.y) / dt;
        lastPointerRef.current = { x: e.clientX, y: e.clientY, t: now };

        const velocityBoost = Math.min(1.4, 1 + Math.hypot(vx, vy) * 0.25);
        const maxDeg = 4.5 * velocityBoost;
        const rotateY = Math.max(-7, Math.min(7, (px - 0.5) * 2 * maxDeg));
        const rotateX = Math.max(-7, Math.min(7, (0.5 - py) * 2 * maxDeg));

        setTiltStyle({
            transform: `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`,
            transition: 'transform 0.1s ease-out',
        });
    };

    const handlePointerLeave = () => {
        lastPointerRef.current = { x: 0, y: 0, t: 0 };
        setTiltStyle({
            transform: 'perspective(900px) rotateX(0deg) rotateY(0deg)',
            transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
        });
    };

    const discount = calcDiscount(product);
    const hasDiscount = discount > 0;
    const displayPrice = getDisplayPrice(product);
    const isOutOfStock = product.stock === 0;
    const productUrl = `/product/${product.id}?category=${product.category ?? ''}`;
    const isBusy = btnState === 'loading';

    // ── Button-to-Progress Add to Cart ────────────────────────────────────────
    const handleAddToCart = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (isOutOfStock || isBusy) return;

        setBtnState('loading');

        try {
            const productId = product.id ?? product._id;

            const success = await addToCart(
                productId,
                1,
                null,
                {
                    ...product,
                    id: productId,
                    price: Number(displayPrice ?? product.price ?? 0),
                }
            );

            if (success) {
                setBtnState('success');
                toast.success(`${product.name} added to cart!`);
                setTimeout(() => setBtnState('idle'), 1400);
            } else {
                setBtnState('error');
                setTimeout(() => setBtnState('idle'), 1200);
            }
        } catch (error) {
            console.error('Failed to add product to cart:', error);
            setBtnState('error');
            toast.error('Failed to add to cart. Please try again.');
            setTimeout(() => setBtnState('idle'), 1200);
        }
    };

    return (
        <div
            ref={cardRef}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            style={{
                borderRadius: '16px',
                willChange: 'transform',
                ...tiltStyle,
            }}
            className={`
        group relative bg-white border transition-colors transition-shadow duration-300 overflow-hidden rounded-2xl
        ${isOutOfStock
                    ? 'border-khajur-border opacity-70'
                    : 'border-khajur-border hover:border-khajur-gold hover:shadow-xl'
                }
      `}
            data-testid={`product-card-${product.id}`}
        >
            {/* ── Badges ─────────────────────────────────────────────────────────── */}
            {hasDiscount && !isOutOfStock && <DiscountBadge discount={discount} />}
            {isOutOfStock && <OutOfStockBadge />}

            {/* ── Liquid Heart Wishlist Button ───────────────────────────────────── */}
            <LiquidHeartButton
                product={product}
                className="absolute top-2.5 left-2.5 z-10"
            />

            {/* ── Product Image ───────────────────────────────────────────────────── */}
            <Link to={productUrl} aria-label={`View ${product.name}`}>
                <div
                    className="aspect-square overflow-hidden bg-white rounded-t-2xl"
                    style={{ borderRadius: '16px 16px 0 0' }}
                >
                    {imgError ? (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-khajur-dark/20">
                            <ImageOff className="w-10 h-10" />
                            <p className="text-xs">No image</p>
                        </div>
                    ) : (
                        <img
                            src={getPrimaryProductImage(product)}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            width={400}
                            height={400}
                            onError={() => setImgError(true)}
                            style={{ borderRadius: '16px 16px 0 0' }}
                            className={`
                w-full h-full object-cover transition-transform duration-700 rounded-t-2xl
                ${!isOutOfStock ? 'group-hover:scale-105' : ''}
              `}
                        />
                    )}
                </div>
            </Link>

            {/* ── Product Info ─────────────────────────────────────────────────────── */}
            <div className="p-3 sm:p-5 flex flex-col gap-1.5 sm:gap-2 bg-[#F8F4EC]">

                {/* Category */}
                {product.category && (
                    <p className="text-[10px] uppercase tracking-widest text-khajur-gold font-semibold">
                        {product.category}
                    </p>
                )}

                {/* Name */}
                <Link to={productUrl}>
                    <h3
                        className="
              font-serif text-sm sm:text-lg font-medium text-khajur-primary leading-snug
              group-hover:text-khajur-gold transition-colors break-words
            "
                        style={{ wordBreak: 'break-word', overflowWrap: 'break-word', whiteSpace: 'normal' }}
                        data-testid={`product-name-${product.id}`}
                    >
                        {product.name}
                    </h3>
                </Link>

                {/* Description */}
                <p className="text-xs text-khajur-dark/50 line-clamp-2 leading-relaxed">
                    {stripHtml(product.description)}
                </p>

                {/* ── Price + Button-to-Progress Cart Control ───────────────────────── */}
                <div className="flex items-end justify-between mt-2 sm:mt-3 gap-1.5 sm:gap-2">

                    {/* Price Block */}
                    <div className="flex flex-col gap-0.5">
                        {hasDiscount && (
                            <p className="text-[10px] text-khajur-dark/40 font-medium tracking-wide">
                                On Sale from
                            </p>
                        )}

                        <div className="flex items-baseline gap-1.5 sm:gap-2">
                            <span
                                className="font-serif text-base sm:text-xl font-bold"
                                style={{ color: '#B8922A' }}
                                data-testid={`product-price-${product.id}`}
                            >
                                ₹{displayPrice}
                            </span>

                            {hasDiscount &&
                                (product.original_price || product.sizes?.[0]?.original_price) && (
                                    <span className="text-[10px] sm:text-xs text-khajur-dark/35 line-through">
                                        ₹{product.original_price ?? product.sizes[0].original_price}
                                    </span>
                                )}
                        </div>
                    </div>

                    {/* Add to Cart (Button to Progress) */}
                    <button
                        onClick={handleAddToCart}
                        disabled={isOutOfStock || isBusy}
                        aria-label={
                            isOutOfStock
                                ? `${product.name} is out of stock`
                                : btnState === 'success'
                                    ? `${product.name} added to cart`
                                    : `Add ${product.name} to cart`
                        }
                        className={`
              flex-shrink-0 flex items-center justify-center rounded-lg
              w-9 h-9 sm:w-11 sm:h-11 transition-all duration-300
              ${isOutOfStock
                                ? 'bg-khajur-border text-khajur-dark/30 cursor-not-allowed'
                                : btnState === 'loading'
                                    ? 'bg-khajur-primary text-khajur-cream cursor-wait scale-95 rounded-full'
                                    : btnState === 'success'
                                        ? 'bg-emerald-700 text-white scale-105 rounded-full'
                                        : btnState === 'error'
                                            ? 'bg-red-600 text-white scale-95'
                                            : 'bg-khajur-primary text-khajur-cream hover:bg-khajur-gold hover:text-khajur-primary hover:scale-105'
                            }
            `}
                        data-testid={`add-to-cart-${product.id}`}
                    >
                        {btnState === 'loading' ? (
                            <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                        ) : btnState === 'success' ? (
                            <Check className="w-4 h-4 kk-success-pop" />
                        ) : (
                            <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ProductCard;
