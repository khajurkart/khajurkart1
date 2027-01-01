import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import ProductCard from '../components/ProductCard';
import Breadcrumb from '../components/Breadcrumb';
import { getCache, setCache } from '../utils/cache';
import {
    Filter,
    PackageSearch,
    ShoppingBag,
    ArrowUpDown,
    ChevronDown,
    Check,
    AlertTriangle,
    Search,
    X,
} from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ─── Constants ────────────────────────────────────────────────────────────────

const SORT_OPTIONS = [
    { value: 'featured', label: 'Featured' },
    { value: 'price-low', label: 'Price: Low to High' },
    { value: 'price-high', label: 'Price: High to Low' },
    { value: 'price-min', label: 'Price: Low' },
    { value: 'price-max', label: 'Price: High' },
];

const CATEGORY_ORDER = [
    'dates',
    'nuts',
    'dry fruits',
    'spices',
    'natural spice powder',
    'seeds',
    'stuffed dates',
];

const orderedCategories = (categories) => {
    return [...categories].sort((a, b) => {
        const nameA = (a.name || '').trim().toLowerCase();
        const nameB = (b.name || '').trim().toLowerCase();
        const indexA = CATEGORY_ORDER.indexOf(nameA);
        const indexB = CATEGORY_ORDER.indexOf(nameB);
        if (indexA === -1 && indexB === -1) return nameA.localeCompare(nameB);
        if (indexA === -1) return 1;
        if (indexB === -1) return -1;
        return indexA - indexB;
    });
};

// ─── 2. Skeleton Handoff Grid ─────────────────────────────────────────────────

const ProductSkeletonCard = () => (
    <div
        className="bg-white border border-khajur-border overflow-hidden rounded-2xl"
        style={{ borderRadius: '16px' }}
        aria-hidden="true"
    >
        <div className="aspect-square kk-skeleton w-full" />
        <div className="p-3 sm:p-5 bg-[#F8F4EC] space-y-2.5">
            <div className="h-2.5 w-16 rounded-full kk-skeleton" />
            <div className="h-4 w-4/5 rounded kk-skeleton" />
            <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded kk-skeleton" />
                <div className="h-2.5 w-2/3 rounded kk-skeleton" />
            </div>
            <div className="flex items-end justify-between pt-2">
                <div className="h-5 w-16 rounded kk-skeleton" />
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg kk-skeleton" />
            </div>
        </div>
    </div>
);

const ProductSkeletonGrid = () => (
    <div
        className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6 lg:gap-8"
        aria-label="Loading products"
        role="status"
        data-testid="products-skeleton"
    >
        {Array.from({ length: 8 }).map((_, i) => (
            <ProductSkeletonCard key={i} />
        ))}
    </div>
);

// ─── Empty & Error States ─────────────────────────────────────────────────────

const EmptyState = ({ category, searchQuery, onReset }) => (
    <div className="flex flex-col items-center justify-center py-28 gap-6 text-center kk-fade-in">
        <div className="w-16 h-16 flex items-center justify-center bg-khajur-cream rounded-full">
            <PackageSearch className="w-7 h-7 text-khajur-dark/25" />
        </div>

        <div>
            <p className="font-serif text-xl font-medium text-khajur-primary mb-2">
                No products found
            </p>

            <p className="text-sm text-khajur-dark/50 max-w-xs">
                {searchQuery
                    ? `No products matched "${searchQuery}". Try a different keyword.`
                    : category
                        ? `We couldn't find any products in "${category}". Try a different category.`
                        : 'No products are available at the moment. Check back soon.'}
            </p>
        </div>

        {(category || searchQuery) && (
            <button
                onClick={onReset}
                className="
                    flex items-center gap-2 bg-khajur-gold hover:bg-khajur-gold/90
                    text-khajur-primary px-8 py-3 rounded-sm
                    uppercase tracking-widest text-xs font-bold transition-all duration-300
                "
            >
                <ShoppingBag className="w-4 h-4" />
                View All Products
            </button>
        )}
    </div>
);

const ErrorState = ({ onRetry }) => (
    <div className="flex flex-col items-center justify-center py-28 gap-4 text-center kk-fade-in">
        <div className="w-16 h-16 flex items-center justify-center bg-red-50 rounded-full border border-red-100">
            <AlertTriangle className="w-7 h-7 text-red-400" />
        </div>
        <p className="font-serif text-xl font-medium text-khajur-primary">
            Unable to load products
        </p>
        <p className="text-sm text-khajur-dark/50 max-w-xs">
            Please check your internet connection and try again.
        </p>
        <button
            type="button"
            onClick={onRetry}
            className="mt-2 px-6 py-2.5 bg-khajur-primary text-khajur-cream text-xs font-bold uppercase tracking-widest rounded-lg hover:bg-khajur-primary/90 transition-colors"
        >
            Retry
        </button>
    </div>
);

// ─── 3. Category Tabs with Sliding Pill Glide ─────────────────────────────────

const CategoryTabGlide = ({ categories, selected, onSelect }) => {
    const containerRef = useRef(null);
    const btnRefs = useRef({});
    const [pillStyle, setPillStyle] = useState({ opacity: 0, width: 0, transform: 'translate(0px, 0px)' });

    const allTabs = useMemo(
        () => [{ slug: '', name: 'All Products', testId: 'category-all' }, ...categories.map((c) => ({
            slug: c.slug,
            name: c.name,
            testId: `category-${c.slug}`,
        }))],
        [categories]
    );

    const updatePill = useCallback(() => {
        const container = containerRef.current;
        const activeBtn = btnRefs.current[selected];
        if (!container || !activeBtn) return;

        setPillStyle({
            opacity: 1,
            width: activeBtn.offsetWidth,
            height: activeBtn.offsetHeight,
            transform: `translate(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px)`,
        });
    }, [selected]);

    useEffect(() => {
        updatePill();
        const onResize = () => updatePill();
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [updatePill, allTabs]);

    return (
        <div
            ref={containerRef}
            role="tablist"
            aria-label="Filter products by category"
            className="relative flex flex-wrap gap-2"
        >
            {/* Gliding active pill indicator */}
            <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 rounded-full bg-khajur-primary shadow-sm transition-all duration-300 ease-out"
                style={{
                    ...pillStyle,
                    zIndex: 0,
                }}
            />

            {allTabs.map((tab) => {
                const isActive = selected === tab.slug;
                return (
                    <button
                        key={tab.slug || 'all'}
                        ref={(el) => { btnRefs.current[tab.slug] = el; }}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onSelect(tab.slug)}
                        data-testid={tab.testId}
                        className={`
                            relative z-10 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider
                            transition-colors duration-200 border
                            ${isActive
                                ? 'text-khajur-cream border-transparent'
                                : 'bg-transparent border-khajur-border text-khajur-primary hover:border-khajur-gold'
                            }
                        `}
                    >
                        {tab.name}
                    </button>
                );
            })}
        </div>
    );
};

// ─── Standard Sort Dropdown ───────────────────────────────────────────────────

const SortDropdown = ({ value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    const selectedLabel =
        SORT_OPTIONS.find((option) => option.value === value)?.label ?? 'Featured';

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const handleSelect = (optionValue) => {
        onChange(optionValue);
        setIsOpen(false);
    };

    return (
        <div className="flex items-center gap-2.5 flex-shrink-0">
            <span className="hidden sm:inline text-[11px] uppercase tracking-widest font-semibold text-khajur-dark/45">
                Sort By
            </span>

            <div className="relative" ref={dropdownRef}>
                <button
                    type="button"
                    onClick={() => setIsOpen((prev) => !prev)}
                    data-testid="sort-dropdown"
                    aria-expanded={isOpen}
                    aria-haspopup="listbox"
                    className={`
                        flex items-center justify-between gap-3
                        min-w-[195px] pl-2 pr-3.5 py-1.5 rounded-full text-xs font-semibold
                        border transition-all duration-200 cursor-pointer shadow-sm
                        bg-[#F8F4EC] text-khajur-primary
                        ${isOpen
                            ? 'border-khajur-gold ring-2 ring-khajur-gold/25 bg-white'
                            : 'border-khajur-border hover:border-khajur-gold hover:bg-white'
                        }
                    `}
                >
                    <span className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-full bg-khajur-primary text-khajur-gold flex items-center justify-center flex-shrink-0">
                            <ArrowUpDown className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">{selectedLabel}</span>
                    </span>
                    <ChevronDown
                        className={`w-4 h-4 text-khajur-gold flex-shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : 'rotate-0'}`}
                    />
                </button>

                {isOpen && (
                    <div
                        role="listbox"
                        className="
                            absolute right-0 top-full mt-2 z-50
                            min-w-[220px] bg-[#FDFBF7]
                            border border-khajur-gold/30
                            rounded-2xl shadow-[0_12px_32px_rgba(15,61,46,0.14)]
                            p-2 space-y-1
                        "
                    >
                        <p className="px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-khajur-gold">
                            Sort Order
                        </p>

                        {SORT_OPTIONS.map((option, index) => {
                            const isActive = option.value === value;
                            return (
                                <React.Fragment key={option.value}>
                                    {index === 3 && (
                                        <div className="h-px bg-khajur-gold/20 my-1.5 mx-2" />
                                    )}
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={isActive}
                                        onClick={() => handleSelect(option.value)}
                                        className={`
                                            w-full flex items-center justify-between gap-3
                                            px-3.5 py-2.5 rounded-xl text-xs font-semibold text-left
                                            transition-colors duration-150 cursor-pointer
                                            ${isActive
                                                ? 'bg-khajur-primary text-khajur-cream shadow-sm'
                                                : 'text-khajur-primary hover:bg-[#F3EDE0]'
                                            }
                                        `}
                                    >
                                        <span>{option.label}</span>
                                        {isActive ? (
                                            <span className="w-5 h-5 rounded-full bg-khajur-gold/20 flex items-center justify-center flex-shrink-0">
                                                <Check className="w-3 h-3 text-khajur-gold" />
                                            </span>
                                        ) : null}
                                    </button>
                                </React.Fragment>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const Products = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();

    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    const [selected, setSelected] = useState(searchParams.get('category') || '');
    const [sortBy, setSortBy] = useState('featured');
    const [searchQuery, setSearchQuery] = useState('');
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const mobileSearchInputRef = useRef(null);

    useEffect(() => {
        if (mobileSearchOpen && mobileSearchInputRef.current) {
            const timer = setTimeout(() => mobileSearchInputRef.current?.focus(), 140);
            return () => clearTimeout(timer);
        }
    }, [mobileSearchOpen]);

    useEffect(() => {
        const category = new URLSearchParams(location.search).get('category') || '';
        setSelected(category);
    }, [location.search]);

    const fetchCategories = useCallback(async () => {
        const cached = getCache('categories');
        if (cached) {
            setCategories(cached);
            return;
        }
        try {
            const { data } = await axios.get(`${API}/categories`);
            setCache('categories', data);
            setCategories(data);
        } catch (err) {
            console.error('Failed to fetch categories:', err);
            setCategories([]);
        }
    }, []);

    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    const fetchProducts = useCallback(async () => {
        setLoading(true);
        setError(false);
        try {
            const url = selected
                ? `${API}/products?category=${encodeURIComponent(selected)}`
                : `${API}/products`;
            const { data } = await axios.get(url);
            setProducts(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Failed to fetch products:', err);
            setError(true);
            setProducts([]);
        } finally {
            setLoading(false);
        }
    }, [selected]);

    useEffect(() => {
        fetchProducts();
    }, [fetchProducts]);

    const displayProducts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = q
            ? products.filter(
                (p) =>
                    p.name?.toLowerCase().includes(q) ||
                    p.category?.toLowerCase().includes(q) ||
                    p.description?.toLowerCase().includes(q)
            )
            : products;

        const items = [...filtered];
        const compareStock = (a, b) => {
            const aOut = Number(a.stock ?? 0) <= 0;
            const bOut = Number(b.stock ?? 0) <= 0;
            return Number(aOut) - Number(bOut);
        };

        switch (sortBy) {
            case 'price-low':
                return items.sort((a, b) => compareStock(a, b) || Number(a.price) - Number(b.price));
            case 'price-high':
                return items.sort((a, b) => compareStock(a, b) || Number(b.price) - Number(a.price));
            case 'price-min':
                return items.sort((a, b) => compareStock(a, b) || Number(a.price) - Number(b.price)).slice(0, 1);
            case 'price-max':
                return items.sort((a, b) => compareStock(a, b) || Number(b.price) - Number(a.price)).slice(0, 1);
            default:
                return items.sort(compareStock);
        }
    }, [products, sortBy, searchQuery]);

    const handleCategory = (slug) => {
        navigate(slug ? `/products?category=${encodeURIComponent(slug)}` : '/products');
    };

    const displayCategories = useMemo(() => orderedCategories(categories), [categories]);

    // ── Dynamic BreadcrumbList JSON-LD ─────────────────────────────────────────
    useEffect(() => {
        const siteUrl = 'https://www.khajurkart.com';
        const items = [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Products', item: `${siteUrl}/products` },
        ];

        if (selected) {
            const matched = categories.find((c) => c.slug === selected);
            items.push({
                '@type': 'ListItem',
                position: 3,
                name: matched?.name || selected,
                item: `${siteUrl}/products?category=${encodeURIComponent(selected)}`,
            });
        }

        const scriptId = 'khajurkart-breadcrumb-jsonld';
        let el = document.getElementById(scriptId);
        if (!el) {
            el = document.createElement('script');
            el.type = 'application/ld+json';
            el.id = scriptId;
            document.head.appendChild(el);
        }
        el.textContent = JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: items,
        });

        return () => {
            const existing = document.getElementById(scriptId);
            if (existing) existing.remove();
        };
    }, [selected, categories]);

    return (
        <div
            id="main-content"
            className="min-h-screen bg-white py-16 md:py-24"
            data-testid="products-page"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-12">
                <Breadcrumb items={[
                    { label: 'Home', to: '/' },
                    { label: 'Products', to: '/products' },
                    ...(selected ? [{ label: categories.find((category) => category.slug === selected)?.name || 'Category', to: `/products?category=${encodeURIComponent(selected)}` }] : []),
                ]} />

                {/* ── Page Header ── */}
                <div className="border-b border-khajur-gold/20 pb-10 mb-12">
                    <p className="text-xs uppercase tracking-widest text-khajur-gold font-medium mb-2">
                        Collection
                    </p>

                    <div className="flex items-center justify-between gap-3">
                        <h1 className="font-serif text-4xl md:text-5xl font-medium text-khajur-primary leading-tight">
                            {selected ? (categories.find((category) => category.slug === selected)?.name || 'Category') + ' Products' : 'Our Products'}
                        </h1>

                        {/* Mobile-only search toggle beside "Our Products" heading */}
                        <button
                            type="button"
                            onClick={() => {
                                if (mobileSearchOpen) {
                                    setSearchQuery('');
                                    setMobileSearchOpen(false);
                                } else {
                                    setMobileSearchOpen(true);
                                }
                            }}
                            aria-label={mobileSearchOpen ? 'Close product search' : 'Search products'}
                            aria-expanded={mobileSearchOpen}
                            data-testid="mobile-products-search-toggle"
                            className={`
                                md:hidden flex-shrink-0 w-10 h-10 rounded-full border
                                flex items-center justify-center transition-all duration-200
                                ${mobileSearchOpen
                                    ? 'bg-khajur-primary border-khajur-primary text-khajur-cream shadow-sm'
                                    : 'bg-[#F8F4EC] border-khajur-border text-khajur-primary hover:border-khajur-gold'
                                }
                            `}
                        >
                            {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                        </button>
                    </div>

                    {/* Mobile-only expandable full-width search bar below heading */}
                    <div
                        className={`
                            md:hidden overflow-hidden transition-all duration-300 ease-out
                            ${mobileSearchOpen ? 'max-h-20 opacity-100 mt-4' : 'max-h-0 opacity-0 mt-0'}
                        `}
                    >
                        <div className="flex items-center w-full bg-[#F8F4EC] border border-khajur-primary/40 focus-within:border-khajur-gold focus-within:ring-2 focus-within:ring-khajur-gold/20 rounded-full px-3.5 py-2 shadow-sm">
                            <Search className="w-4 h-4 text-khajur-primary/60 flex-shrink-0" />
                            <input
                                ref={mobileSearchInputRef}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        setSearchQuery('');
                                        setMobileSearchOpen(false);
                                    }
                                }}
                                placeholder="Search products..."
                                aria-label="Search products"
                                tabIndex={mobileSearchOpen ? 0 : -1}
                                className="flex-1 min-w-0 bg-transparent text-sm text-khajur-primary placeholder:text-khajur-dark/40 px-2.5 focus:outline-none"
                                data-testid="mobile-products-search-input"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery('');
                                        mobileSearchInputRef.current?.focus();
                                    }}
                                    aria-label="Clear search"
                                    className="p-1 text-khajur-dark/45 hover:text-khajur-primary flex-shrink-0"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setMobileSearchOpen(false);
                                }}
                                className="ml-1 pl-2 border-l border-khajur-border text-[10px] font-bold uppercase tracking-wider text-khajur-dark/55 hover:text-khajur-primary flex-shrink-0"
                            >
                                Close
                            </button>
                        </div>
                    </div>

                    <p className="text-sm text-khajur-dark/50 mt-3 max-w-xl leading-relaxed">
                        {selected
                            ? `Browse ${categories.find((category) => category.slug === selected)?.name || 'selected'} products in the KhajurKart catalogue. Review each listing for its current sizes, price, description, and availability.`
                            : 'Explore KhajurKart’s online catalogue of dates, dry fruits, nuts, spices, seeds, stuffed dates, and other categories. A Gift Hampers & Nikah Pouches category is also listed; check it for current item availability.'}
                    </p>
                </div>

                {/* ── Filter (Tab Pill Glide) & Sort Bar ── */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 mb-12">
                    <div data-testid="category-filter">
                        <div className="flex items-center gap-2 mb-4">
                            <Filter className="w-4 h-4 text-khajur-gold" />
                            <p className="text-xs uppercase tracking-widest font-medium text-khajur-dark/50">
                                Filter by Category
                            </p>
                        </div>

                        <CategoryTabGlide
                            categories={displayCategories}
                            selected={selected}
                            onSelect={handleCategory}
                        />
                    </div>

                    {!loading && products.length > 0 && (
                        <div className="lg:ml-auto">
                            <SortDropdown value={sortBy} onChange={setSortBy} />
                        </div>
                    )}
                </div>

                {/* ── Products Grid with Skeleton Handoff ── */}
                {loading ? (
                    <ProductSkeletonGrid />
                ) : error ? (
                    <ErrorState onRetry={fetchProducts} />
                ) : displayProducts.length === 0 ? (
                    <EmptyState
                        category={selected}
                        searchQuery={searchQuery}
                        onReset={() => {
                            setSearchQuery('');
                            setMobileSearchOpen(false);
                            handleCategory('');
                        }}
                    />
                ) : (
                    <div
                        className="kk-fade-in grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6 lg:gap-8"
                        data-testid="products-grid"
                    >
                        {displayProducts.map((product) => (
                            <ProductCard key={product.id} product={product} />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Products;
