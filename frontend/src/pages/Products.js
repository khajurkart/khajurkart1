import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import ProductCard from '../components/ProductCard';
import { getCache, setCache } from '../utils/cache';
import {
    Filter,
    PackageSearch,
    ShoppingBag,
    ArrowUpDown,
    ChevronDown,
    Check,
    Search,
    X,
    AlertTriangle,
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

// ─── 1. Expandable Search Component ───────────────────────────────────────────

const ExpandableSearch = ({ value, onChange }) => {
    const [expanded, setExpanded] = useState(Boolean(value));
    const inputRef = useRef(null);

    useEffect(() => {
        if (expanded && inputRef.current) {
            const timer = setTimeout(() => inputRef.current?.focus(), 140);
            return () => clearTimeout(timer);
        }
    }, [expanded]);

    const handleOpen = () => setExpanded(true);

    const handleClear = () => {
        onChange('');
        inputRef.current?.focus();
    };

    const handleCollapse = () => {
        onChange('');
        setExpanded(false);
    };

    return (
        <div
            className={`
                relative flex items-center bg-[#F8F4EC] border rounded-full
                transition-all duration-300 ease-out overflow-hidden
                ${expanded
                    ? 'w-full sm:w-72 md:w-80 border-khajur-primary shadow-sm ring-2 ring-khajur-primary/10 px-3'
                    : 'w-10 h-10 border-khajur-border hover:border-khajur-gold justify-center cursor-pointer'
                }
            `}
            data-testid="expandable-search"
        >
            <button
                type="button"
                onClick={expanded ? () => inputRef.current?.focus() : handleOpen}
                aria-label={expanded ? 'Search products' : 'Open search'}
                aria-expanded={expanded}
                className="flex items-center justify-center flex-shrink-0 text-khajur-primary hover:text-khajur-gold transition-colors h-10 w-6"
            >
                <Search className="w-4 h-4" />
            </button>

            <input
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Escape') handleCollapse();
                }}
                placeholder="Search products…"
                aria-label="Search products by name"
                tabIndex={expanded ? 0 : -1}
                className={`
                    bg-transparent text-xs sm:text-sm text-khajur-primary placeholder:text-khajur-dark/40
                    focus:outline-none transition-all duration-300
                    ${expanded ? 'flex-1 min-w-0 opacity-100 pl-2 pr-1 py-2' : 'w-0 opacity-0 pointer-events-none'}
                `}
                data-testid="product-search-input"
            />

            {expanded && value && (
                <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear search"
                    className="p-1 text-khajur-dark/40 hover:text-khajur-primary transition-colors flex-shrink-0"
                    data-testid="product-search-clear"
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            )}

            {expanded && (
                <button
                    type="button"
                    onClick={handleCollapse}
                    aria-label="Close search"
                    className="ml-1 pl-2 border-l border-khajur-border text-[10px] font-bold uppercase tracking-wider text-khajur-dark/50 hover:text-khajur-primary transition-colors flex-shrink-0"
                    data-testid="product-search-close"
                >
                    Close
                </button>
            )}
        </div>
    );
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
                    ? `No products matched "${searchQuery}". Try another keyword.`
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

// ─── 5. Origin-Aware Sort Dropdown ────────────────────────────────────────────

const SortDropdown = ({ value, onChange }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [placement, setPlacement] = useState({ vertical: 'bottom', horizontal: 'right' });
    const dropdownRef = useRef(null);
    const triggerRef = useRef(null);

    const selectedLabel =
        SORT_OPTIONS.find((option) => option.value === value)?.label ?? 'Featured';

    const computePlacement = useCallback(() => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const menuHeight = 230;
        const menuWidth = 195;

        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const vertical = spaceBelow < menuHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';

        const spaceRight = window.innerWidth - rect.left;
        const horizontal = spaceRight < menuWidth ? 'right' : 'left';

        setPlacement({ vertical, horizontal });
    }, []);

    const toggleOpen = () => {
        if (!isOpen) computePlacement();
        setIsOpen((prev) => !prev);
    };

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

    const originClass =
        placement.vertical === 'top'
            ? placement.horizontal === 'right' ? 'origin-bottom-right' : 'origin-bottom-left'
            : placement.horizontal === 'right' ? 'origin-top-right' : 'origin-top-left';

    const positionClass = `${placement.vertical === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${
        placement.horizontal === 'right' ? 'right-0' : 'left-0'
    }`;

    return (
        <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
                <ArrowUpDown className="w-4 h-4 text-khajur-gold" />
                <span className="text-xs uppercase tracking-widest font-medium text-khajur-dark/50">
                    Sort By
                </span>
            </div>

            <div className="relative" ref={dropdownRef}>
                <button
                    ref={triggerRef}
                    type="button"
                    onClick={toggleOpen}
                    data-testid="sort-dropdown"
                    aria-expanded={isOpen}
                    aria-haspopup="listbox"
                    className={`
                        flex items-center justify-between gap-6
                        min-w-[180px] px-4 py-2 rounded-lg text-xs font-medium
                        border transition-all duration-200 cursor-pointer
                        bg-[#F8F4EC] text-khajur-primary
                        ${isOpen
                            ? 'border-khajur-primary ring-2 ring-khajur-primary/20'
                            : 'border-khajur-border hover:border-khajur-primary'
                        }
                    `}
                >
                    <span>{selectedLabel}</span>
                    <ChevronDown
                        className={`w-4 h-4 text-khajur-primary transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : 'rotate-0'
                        }`}
                    />
                </button>

                {isOpen && (
                    <div
                        role="listbox"
                        className={`
                            kk-menu-in ${originClass} ${positionClass}
                            absolute z-50 min-w-[190px] max-w-[calc(100vw-2rem)]
                            bg-[#F8F4EC] border border-khajur-primary/20
                            rounded-xl shadow-xl overflow-hidden
                        `}
                    >
                        {SORT_OPTIONS.map((option, index) => {
                            const isActive = option.value === value;
                            return (
                                <React.Fragment key={option.value}>
                                    {index === 3 && (
                                        <div className="h-px bg-khajur-primary/10 mx-3" />
                                    )}
                                    <button
                                        role="option"
                                        aria-selected={isActive}
                                        onClick={() => handleSelect(option.value)}
                                        className={`
                                            w-full flex items-center justify-between
                                            px-4 py-3 text-xs font-medium text-left
                                            transition-all duration-150 cursor-pointer
                                            ${isActive
                                                ? 'bg-khajur-primary text-khajur-cream'
                                                : 'text-khajur-primary hover:bg-khajur-primary/10'
                                            }
                                        `}
                                    >
                                        <span>{option.label}</span>
                                        {isActive && (
                                            <Check className="w-3.5 h-3.5 text-khajur-gold flex-shrink-0" />
                                        )}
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

    useEffect(() => {
        document.title = 'Our Products — KhajurKart';
        return () => {
            document.title = 'KhajurKart — Premium Dates, Dry Fruits & Spices';
        };
    }, []);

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

    const handleReset = () => {
        setSearchQuery('');
        handleCategory('');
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

                {/* ── Page Header with Expandable Search ── */}
                <div className="border-b border-khajur-gold/20 pb-10 mb-12">
                    <p className="text-xs uppercase tracking-widest text-khajur-gold font-medium mb-2">
                        Collection
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <h1 className="font-serif text-4xl md:text-5xl font-medium text-khajur-primary leading-tight">
                            Our Products
                        </h1>

                        <ExpandableSearch value={searchQuery} onChange={setSearchQuery} />
                    </div>

                    <p className="text-sm text-khajur-dark/50 mt-3 max-w-xl leading-relaxed">
                        Explore our premium collection of dates, nuts, dry fruits, and spices —
                        sourced from the finest origins around the world.
                    </p>
                </div>

                {/* ── Filter (Tab Pill Glide) & Origin-Aware Sort Bar ── */}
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
                        onReset={handleReset}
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
