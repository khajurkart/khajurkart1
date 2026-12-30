import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
    Search,
    ShoppingCart,
    User,
    Menu,
    X,
    Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import AuthModal from './AuthModal';

const NAV_LINKS = [
    { label: 'Home', to: '/' },
    { label: 'About Us', to: '/about' },
    { label: 'Products', to: '/products' },
    { label: 'Bulk Orders', to: '/bulk-orders' },
    { label: 'Contact Us', to: '/contact' },
];

// ─── Free Delivery Announcement ───────────────────────────────────────────────

const FreeDeliveryBanner = () => {
    const announcement = (
        <div className="announcement-content">
            <Truck
                className="announcement-truck"
                aria-hidden="true"
            />

            <span>
                Enjoy <strong>FREE DELIVERY</strong> on orders above{' '}
                <strong>₹2,000!</strong>
            </span>

            <span
                className="announcement-separator"
                aria-hidden="true"
            >
                |
            </span>

            <span>
                More shopping, more savings — only at KhajurKart.
            </span>
        </div>
    );

    return (
        <div
            className="free-delivery-banner"
            role="region"
            aria-label="Free delivery announcement"
        >
            <div className="announcement-marquee">
                <div className="announcement-track">
                    <div className="announcement-group">
                        {announcement}
                    </div>

                    <div
                        className="announcement-group"
                        aria-hidden="true"
                    >
                        {announcement}
                    </div>
                </div>
            </div>

            <style>{`
                .free-delivery-banner {
                    position: relative;
                    width: 100%;
                    overflow: hidden;
                    background: #C6A962;
                    color: #0F3D2E;
                    isolation: isolate;
                }

                .announcement-marquee {
                    position: relative;
                    display: block;
                    width: 100%;
                    max-width: 100%;
                    overflow: hidden;
                }

                .announcement-track {
                    display: flex;
                    flex-wrap: nowrap;
                    width: max-content;
                    max-width: none;
                    position: relative;
                    left: 0;
                    gap: 0;
                    animation: khajur-delivery-marquee 28s linear infinite;
                    will-change: transform;
                    transform: translate3d(0, 0, 0);
                }

                .announcement-group {
                    display: flex;
                    flex: 0 0 auto;
                    align-items: center;
                    width: max-content;
                    padding: 10px 0;
                    white-space: nowrap;
                }

                .announcement-content {
                    display: inline-flex;
                    flex: 0 0 auto;
                    align-items: center;
                    gap: 9px;
                    padding: 0 28px;
                    white-space: nowrap;
                    font-size: 15px;
                    line-height: 1.5;
                }

                .announcement-truck {
                    width: 20px;
                    height: 20px;
                    flex-shrink: 0;
                }

                .announcement-separator {
                    margin: 0 3px;
                    opacity: 0.6;
                }

                /*
                  Each group has the same width.
                  The track starts one full group-width to the right,
                  then travels left by exactly one group-width.
                  This makes the loop seamless on desktop and mobile.
                */
                @keyframes khajur-delivery-marquee {
                    0% {
                        transform: translate3d(100vw, 0, 0);
                    }

                    100% {
                        transform: translate3d(
                            calc(100vw - 100% - 100vw),
                            0,
                            0
                        );
                    }
                }

                /* Pause when hovered with a mouse */
                @media (hover: hover) {
                    .free-delivery-banner:hover .announcement-track {
                        animation-play-state: paused;
                    }
                }

                @media (max-width: 640px) {
                    .announcement-group {
                        padding: 9px 0;
                    }

                    .announcement-content {
                        gap: 6px;
                        padding: 0 16px;
                        font-size: 12px;
                    }

                    .announcement-truck {
                        width: 16px;
                        height: 16px;
                    }

                    .announcement-separator {
                        margin: 0 2px;
                    }
                }

                @media (prefers-reduced-motion: reduce) {
                    .announcement-track {
                        animation: none;
                        transform: none;
                    }

                    .announcement-group:nth-child(2) {
                        display: none;
                    }
                }
            `}</style>
        </div>
    );
};

// ─── Navigation Link ──────────────────────────────────────────────────────────

const NavLink = ({ to, label, isActive, onClick, testId }) => (
    <Link
        to={to}
        onClick={onClick}
        data-testid={testId}
        className={`
            relative font-sans text-sm uppercase tracking-wider font-semibold
            transition-colors duration-200 pb-0.5 whitespace-nowrap
            ${isActive
                ? 'text-khajur-gold'
                : 'text-khajur-cream/80 hover:text-white'
            }
            after:absolute after:bottom-0 after:left-0 after:h-px after:bg-khajur-gold
            after:transition-all after:duration-300
            ${isActive ? 'after:w-full' : 'after:w-0 hover:after:w-full'}
        `}
    >
        {label}
    </Link>
);

// ─── 1. Desktop Expandable Search Form ────────────────────────────────────────

const ExpandableSearchForm = ({ value, onChange, onSubmit }) => {
    const [expanded, setExpanded] = useState(false);
    const inputRef = useRef(null);
    const wrapperRef = useRef(null);

    useEffect(() => {
        if (expanded && inputRef.current) {
            const timer = setTimeout(() => inputRef.current?.focus(), 140);
            return () => clearTimeout(timer);
        }
    }, [expanded]);

    useEffect(() => {
        if (!expanded) return;
        const handleClickOutside = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setExpanded(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [expanded]);

    const handleFormSubmit = (e) => {
        e.preventDefault();
        if (!expanded) {
            setExpanded(true);
            return;
        }
        if (value.trim()) {
            onSubmit(e);
            setExpanded(false);
        } else {
            inputRef.current?.focus();
        }
    };

    const handleCollapse = () => {
        onChange({ target: { value: '' } });
        setExpanded(false);
    };

    return (
        <form
            ref={wrapperRef}
            onSubmit={handleFormSubmit}
            className="hidden md:flex items-center relative w-9 h-9 flex-shrink-0 z-20"
            data-testid="navbar-expandable-search"
        >
            <div
                className={`
                    absolute right-0 top-1/2 -translate-y-1/2 flex items-center rounded-full border overflow-hidden
                    transition-all duration-300 ease-out
                    ${expanded
                        ? 'w-60 lg:w-72 bg-khajur-primary border-khajur-gold px-3 shadow-[0_6px_24px_rgba(0,0,0,0.35)]'
                        : 'w-9 h-9 bg-transparent border-white/20 hover:border-khajur-gold justify-center'
                    }
                `}
            >
                <button
                    type="button"
                    onClick={() => (expanded ? handleFormSubmit({ preventDefault: () => {} }) : setExpanded(true))}
                    aria-label={expanded ? 'Submit search' : 'Open search'}
                    aria-expanded={expanded}
                    className="flex items-center justify-center text-khajur-cream/80 hover:text-khajur-gold transition-colors flex-shrink-0 w-5 h-9"
                >
                    <Search className="w-4 h-4" />
                </button>

                <label htmlFor="navbar-search-input" className="sr-only">
                    Search products
                </label>

                <input
                    ref={inputRef}
                    id="navbar-search-input"
                    type="text"
                    placeholder="Search products…"
                    value={value}
                    onChange={onChange}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') handleCollapse();
                    }}
                    tabIndex={expanded ? 0 : -1}
                    className={`
                        bg-transparent text-sm text-khajur-cream placeholder:text-khajur-cream/40
                        focus:outline-none transition-all duration-300
                        ${expanded ? 'flex-1 min-w-0 opacity-100 pl-2 pr-1 py-1.5' : 'w-0 opacity-0 pointer-events-none'}
                    `}
                    data-testid="navbar-search-input"
                />

                {expanded && value && (
                    <button
                        type="button"
                        onClick={() => {
                            onChange({ target: { value: '' } });
                            inputRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="p-0.5 text-khajur-cream/50 hover:text-white transition-colors flex-shrink-0"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                )}

                {expanded && (
                    <button
                        type="button"
                        onClick={handleCollapse}
                        aria-label="Close search"
                        className="ml-1 pl-1.5 border-l border-white/15 text-[10px] font-bold uppercase tracking-wider text-khajur-cream/55 hover:text-khajur-gold transition-colors flex-shrink-0"
                    >
                        Esc
                    </button>
                )}
            </div>
        </form>
    );
};

// ─── Cart Button ──────────────────────────────────────────────────────────────

const CartButton = ({ count }) => (
    <Link
        to="/cart"
        className="relative text-khajur-cream/70 hover:text-white transition-colors duration-200"
        aria-label="Shopping cart"
    >
        <ShoppingCart className="w-5 h-5" />

        {count > 0 && (
            <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 bg-khajur-gold text-khajur-primary text-[10px] font-bold rounded-full flex items-center justify-center">
                {count > 99 ? '99+' : count}
            </span>
        )}
    </Link>
);

// ─── Account Button ───────────────────────────────────────────────────────────

const AccountButton = ({ user, onClick }) => (
    <button
        onClick={onClick}
        className="flex items-center gap-2 text-khajur-cream/70 hover:text-white transition-colors duration-200 group"
        aria-label={user ? `Account: ${user.name}` : 'Sign in'}
        data-testid="account-button"
    >
        <span
            className={`
                flex items-center justify-center transition-all duration-200
                ${user
                    ? 'w-8 h-8 border border-khajur-cream/30 rounded-sm group-hover:border-white/60'
                    : ''
                }
            `}
        >
            <User className="w-5 h-5" />
        </span>

        {user && (
            <span className="hidden sm:block text-sm font-semibold tracking-wide text-khajur-cream/80 group-hover:text-white transition-colors duration-200">
                {user.name?.split(' ')[0] || 'Account'}
            </span>
        )}
    </button>
);

// ─── Main Navbar Component ────────────────────────────────────────────────────

const Navbar = () => {
    const { user } = useAuth();
    const { cartCount } = useCart();

    const navigate = useNavigate();
    const location = useLocation();
    const mobileMenuRef = useRef(null);

    const [menuOpen, setMenuOpen] = useState(false);
    const [authOpen, setAuthOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const handler = () => setScrolled(window.scrollY > 10);

        window.addEventListener('scroll', handler, { passive: true });

        return () => window.removeEventListener('scroll', handler);
    }, []);

    const handleSearch = (e) => {
        e.preventDefault();

        if (query.trim()) {
            navigate(`/search?q=${encodeURIComponent(query.trim())}`);
            setQuery('');
            setMenuOpen(false);
        }
    };

    const handleAuthClick = () => {
        if (user) {
            navigate('/account');
        } else {
            setAuthOpen(true);
        }
    };

    const links = user
        ? [...NAV_LINKS, { label: 'My Orders', to: '/my-orders' }]
        : NAV_LINKS;

    return (
        <>
            <FreeDeliveryBanner />

            <nav
                className={`
                    bg-khajur-primary sticky top-0 z-50
                    transition-shadow duration-300
                    ${scrolled
                        ? 'shadow-[0_4px_24px_rgba(0,0,0,0.3)]'
                        : ''
                    }
                `}
            >
                <div className="max-w-7xl mx-auto px-4 md:px-8 lg:px-12">
                    <div className="flex items-center justify-between gap-4 lg:gap-6 h-20">
                        {/* Logo */}
                        <Link
                            to="/"
                            className="flex items-center gap-2.5 lg:gap-3 group flex-shrink-0"
                        >
                            <img
                                src="https://res.cloudinary.com/dwpqa8pgl/image/upload/v1793271239/Logo_g13mmz.png"
                                alt="KhajurKart"
                                className="h-12 lg:h-14 w-auto"
                            />

                            <span className="font-serif text-xl lg:text-2xl font-bold text-khajur-gold group-hover:text-khajur-gold/80 transition-colors whitespace-nowrap">
                                KhajurKart
                            </span>
                        </Link>

                        {/* Desktop Navigation Links */}
                        <div className="hidden md:flex items-center justify-center flex-1 min-w-0 gap-4 lg:gap-6">
                            {links.map((link) => (
                                <NavLink
                                    key={link.to}
                                    to={link.to}
                                    label={link.label}
                                    isActive={location.pathname === link.to}
                                />
                            ))}
                        </div>

                        {/* Right Actions */}
                        <div className="flex items-center gap-4 lg:gap-5 flex-shrink-0">
                            <div className="hidden md:flex items-center">
                                <ExpandableSearchForm
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    onSubmit={handleSearch}
                                />
                            </div>

                            <AccountButton
                                user={user}
                                onClick={handleAuthClick}
                            />

                            <CartButton count={cartCount} />

                            <button
                                onClick={() => setMenuOpen(!menuOpen)}
                                className="md:hidden text-khajur-cream/70 hover:text-white transition-colors"
                                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                            >
                                {menuOpen
                                    ? <X className="w-6 h-6" />
                                    : <Menu className="w-6 h-6" />
                                }
                            </button>
                        </div>
                    </div>
                </div>

                {/* Mobile Menu */}
                <div
                    ref={mobileMenuRef}
                    className={`
                        md:hidden bg-khajur-primary border-t border-white/5
                        transition-all duration-300 overflow-hidden
                        ${menuOpen
                            ? 'max-h-screen opacity-100'
                            : 'max-h-0 opacity-0'
                        }
                    `}
                >
                    <div className="px-6 py-8 space-y-6">
                        {links.map((link) => (
                            <Link
                                key={link.to}
                                to={link.to}
                                onClick={() => setMenuOpen(false)}
                                className={`
                                    block text-sm uppercase tracking-wider font-semibold
                                    ${location.pathname === link.to
                                        ? 'text-khajur-gold'
                                        : 'text-khajur-cream/80 hover:text-white'
                                    }
                                `}
                            >
                                {link.label}
                            </Link>
                        ))}

                        <button
                            onClick={() => {
                                handleAuthClick();
                                setMenuOpen(false);
                            }}
                            className="flex items-center gap-3 text-khajur-cream/80 hover:text-white transition-colors text-sm font-semibold uppercase tracking-wider"
                        >
                            <User className="w-5 h-5" />
                            {user
                                ? (user.name?.split(' ')[0] || 'Account')
                                : 'Sign In'
                            }
                        </button>
                    </div>
                </div>
            </nav>

            <AuthModal
                isOpen={authOpen}
                onClose={() => setAuthOpen(false)}
            />
        </>
    );
};

export default Navbar;
