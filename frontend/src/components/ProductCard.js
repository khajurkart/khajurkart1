import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, ImageOff, Loader2 } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { toast } from 'sonner';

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

// ─── Discount Ribbon Badge ──────────────────────────────────────────────────────
// Matches your site: khajur-gold color, sharp edges, uppercase tracking-widest

const DiscountBadge = ({ discount }) => (
    <div className="absolute top-0 right-0 z-10 flex items-center">
        <div
            style={{
                width: 0,
                height: 0,
                borderTop: '16px solid transparent',
                borderBottom: '16px solid transparent',
                borderRight: '12px solid #1a3a2a', // khajur-primary
            }}
        />
        <div className="bg-khajur-primary text-khajur-gold pr-3 pl-1 h-8 flex items-center text-[10px] font-extrabold tracking-[0.12em] uppercase whitespace-nowrap">
            {discount}% OFF
        </div>
    </div>
);

// ─── Out of Stock Badge ─────────────────────────────────────────────────────────

const OutOfStockBadge = () => (
    <div
        className="
      absolute top-3 left-0 z-10
      bg-khajur-primary text-khajur-cream
      px-3 py-1
      text-[10px] font-bold tracking-widest uppercase
    "
    >
        Sold Out
    </div>
);

// ─── Main Component ────────────────────────────────────────────────────────────

const ProductCard = ({ product }) => {
    const { addToCart } = useCart();
    const [adding, setAdding] = useState(false);
    const [imgError, setImgError] = useState(false);

    const discount = calcDiscount(product);
    const hasDiscount = discount > 0;
    const displayPrice = getDisplayPrice(product);
    const isOutOfStock = product.stock === 0;
    const productUrl = `/product/${product.id}?category=${product.category ?? ''}`;

    const handleAddToCart = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (isOutOfStock || adding) return;

        setAdding(true);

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

            // Show success only when CartContext confirms the item was added.
            if (success) {
                toast.success(`${product.name} added to cart!`);
            }
        } catch (error) {
            console.error('Failed to add product to cart:', error);
            toast.error('Failed to add to cart. Please try again.');
        } finally {
            setAdding(false);
        }
    };

    return (
        <div
            className={`
        group relative bg-white border transition-all duration-500 overflow-hidden rounded-2xl
        ${isOutOfStock
                    ? 'border-khajur-border opacity-70'
                    : 'border-khajur-border hover:border-khajur-gold hover:shadow-xl'
                }
      `}
            style={{ borderRadius: '16px' }}
            data-testid={`product-card-${product.id}`}
        >

            {/* ── Badges ─────────────────────────────────────────────────────────── */}
            {hasDiscount && !isOutOfStock && <DiscountBadge discount={discount} />}
            {isOutOfStock && <OutOfStockBadge />}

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

                {/* ── Price + Cart ──────────────────────────────────────────────────── */}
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
                                className="font-serif text-base sm:text-xl font-bold" style={{ color: '#B8922A' }}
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

                    {/* Add to Cart */}
                    <button
                        onClick={handleAddToCart}
                        disabled={isOutOfStock || adding}
                        aria-label={
                            isOutOfStock
                                ? `${product.name} is out of stock`
                                : `Add ${product.name} to cart`
                        }
                        className={`
              flex-shrink-0 flex items-center justify-center
              w-9 h-9 sm:w-11 sm:h-11 transition-all duration-300
              ${isOutOfStock
                                ? 'bg-khajur-border text-khajur-dark/30 cursor-not-allowed'
                                : adding
                                    ? 'bg-khajur-primary text-khajur-cream cursor-wait scale-95'
                                    : 'bg-khajur-primary text-khajur-cream hover:bg-khajur-gold hover:text-khajur-primary hover:scale-105'
                            }
            `}
                        data-testid={`add-to-cart-${product.id}`}
                    >
                        {adding
                            ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                            : <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        }
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ProductCard;
