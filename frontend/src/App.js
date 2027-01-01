import React, { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from 'sonner';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import ErrorBoundary from './components/ErrorBoundary';
import AdminProtectedRoute from './components/AdminProtectedRoute';
import SEO, { upsertJsonLd } from './components/SEO';
import { useLocation } from 'react-router-dom';

// ── Eagerly loaded components (always needed) ──────────────────────────────────
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import FloatingButtons from './components/FloatingButtons';
import ScrollToTop from "./components/ScrollToTop";

// ── Lazy loaded pages ──────────────────────────────────────────────────────────
// Main Pages
const Home = lazy(() => import('./pages/Home'));
const Products = lazy(() => import('./pages/Products'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const OrderDetails = lazy(() => import('./pages/OrderDetails'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const Search = lazy(() => import('./pages/Search'));
const MyOrders = lazy(() => import('./pages/MyOrders'));
const BulkOrders = lazy(() => import('./pages/BulkOrders'));

// Account Pages
const Account = lazy(() => import('./pages/Account'));
const Profile = lazy(() => import('./pages/Profile'));
const Addresses = lazy(() => import('./pages/Addresses'));
const TrackOrder = lazy(() => import('./pages/TrackOrder'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));

// Admin Pages
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const AdminProducts = lazy(() => import('./pages/AdminProducts'));
const AdminOrders = lazy(() => import('./pages/AdminOrders'));
const AdminReturns = lazy(() => import('./pages/AdminReturns'));
const AdminReviews = lazy(() => import("./pages/AdminReviews"));

// Support Pages
const Returns = lazy(() => import('./pages/Returns'));
const FAQ = lazy(() => import("./pages/FAQ"));
const ThankYou = lazy(() => import('./pages/ThankYou'));
const NotFound = lazy(() => import('./pages/NotFound'));

// Policy Pages
const DeliveryInfo = lazy(() => import('./pages/DeliveryInfo'));
const ReturnsRefunds = lazy(() => import('./pages/ReturnsRefunds'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));

// ── Loading Fallback ───────────────────────────────────────────────────────────

const PageLoader = () => (
    <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-4">
            <div className="animate-spin w-10 h-10 border-4 border-khajur-gold border-t-transparent rounded-full" />
            <p className="text-sm text-khajur-dark/50 font-medium">Loading...</p>
        </div>
    </div>
);

// ── Scroll Restoration ─────────────────────────────────────────────────────────

if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
}

// ── Main App Component ─────────────────────────────────────────────────────────

function App() {
    return (
        <ErrorBoundary>
            <AuthProvider>
                <CartProvider>
                    <BrowserRouter>

                        {/* ── Skip Navigation Link (Accessibility) ── */}
                        <a
                            href="#main-content"
                            className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[9999] bg-khajur-gold text-khajur-primary px-4 py-2 text-xs font-bold uppercase tracking-widest"
                        >
                            Skip to main content
                        </a>

                        <RouteSEO />
                        <div className="min-h-screen flex flex-col">
                            <Navbar />

                            <main id="main-content" className="flex-grow">
                                <Suspense fallback={
                                    <div className="min-h-screen flex items-center justify-center bg-khajur-cream">
                                        <div className="text-center">
                                            <div className="w-12 h-12 border-4 border-khajur-gold border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                                            <p className="text-khajur-primary font-serif">Loading...</p>
                                        </div>
                                    </div>
                                }>
                                    <Routes>

                                        {/* ── Main Routes ───────────────────────────── */}
                                        <Route path="/" element={<Home />} />
                                        <Route path="/products" element={<Products />} />
                                        <Route path="/product/:id" element={<ProductDetail />} />
                                        <Route path="/bulk-orders" element={<BulkOrders />} />
                                        <Route path="/order/:id" element={<OrderDetails />} />
                                        <Route path="/cart" element={<Cart />} />
                                        <Route path="/checkout" element={<Checkout />} />
                                        <Route path="/about" element={<About />} />
                                        <Route path="/contact" element={<Contact />} />
                                        <Route path="/search" element={<Search />} />
                                        <Route path="/my-orders" element={<MyOrders />} />
                                        <Route path="/account" element={<Account />} />
                                        <Route path="/profile" element={<Profile />} />
                                        <Route path="/addresses" element={<Addresses />} />
                                        <Route path="/track-order" element={<TrackOrder />} />
                                        <Route path="/reset-password" element={<ResetPassword />} />

                                        {/* ── Admin Routes ──────────────────────────── */}
                                        <Route path="/admin/login" element={<AdminLogin />} />
                                        <Route
                                            path="/admin/dashboard"
                                            element={
                                                <AdminProtectedRoute>
                                                    <AdminDashboard />
                                                </AdminProtectedRoute>
                                            }
                                        />
                                        <Route
                                            path="/admin/products"
                                            element={
                                                <AdminProtectedRoute>
                                                    <AdminProducts />
                                                </AdminProtectedRoute>
                                            }
                                        />
                                        <Route
                                            path="/admin/orders"
                                            element={
                                                <AdminProtectedRoute>
                                                    <AdminOrders />
                                                </AdminProtectedRoute>
                                            }
                                        />
                                        <Route
                                            path="/admin/returns"
                                            element={
                                                <AdminProtectedRoute>
                                                    <AdminReturns />
                                                </AdminProtectedRoute>
                                            }
                                        />
                                        <Route
                                            path="/admin/reviews"
                                            element={
                                                <AdminProtectedRoute>
                                                    <AdminReviews />
                                                </AdminProtectedRoute>
                                            }
                                        />

                                        {/* ── Support Routes ────────────────────────── */}
                                        <Route path="/returns" element={<Returns />} />
                                        <Route path="/faq" element={<FAQ />} />
                                        <Route path="/thank-you" element={<ThankYou />} />

                                        {/* ── Policy Routes ─────────────────────────── */}
                                        <Route path="/delivery-info" element={<DeliveryInfo />} />
                                        <Route path="/returns-refunds" element={<ReturnsRefunds />} />
                                        <Route path="/privacy-policy" element={<PrivacyPolicy />} />

                                        {/* ── 404 ───────────────────────────────────── */}
                                        <Route path="*" element={<NotFound />} />

                                    </Routes>
                                </Suspense>
                            </main>

                            <Footer />
                            <FloatingButtons />
                            <ScrollToTop />
                            <Toaster position="top-right" richColors />
                        </div>

                    </BrowserRouter>
                </CartProvider>
            </AuthProvider>
        </ErrorBoundary>
    );
}

function RouteSEO() {
    const location = useLocation();
    const path = location.pathname;
    const privateRoute = /^(\/admin|\/account|\/profile|\/addresses|\/cart|\/checkout|\/my-orders|\/order|\/track-order|\/reset-password|\/thank-you)/.test(path);
    const pages = {
        '/': ['KhajurKart | Dates, Dry Fruits & Spices Online', 'Shop dates, dry fruits, nuts, spices, seeds and gifting selections from KhajurKart.'],
        '/products': ['Dates, Dry Fruits, Nuts & Spices | KhajurKart', 'Browse KhajurKart products including dates, dry fruits, nuts, spices, seeds and gifting selections.'],
        '/about': ['About KhajurKart | Our Story', 'Learn about KhajurKart, an online store for dates, dry fruits, nuts, spices and gifting selections.'],
        '/contact': ['Contact KhajurKart', 'Contact KhajurKart for product and order assistance using the details on our contact page.'],
        '/bulk-orders': ['Bulk Orders & Gifting | KhajurKart', 'Explore bulk ordering and gifting options from KhajurKart. Contact us to discuss your requirements.'],
        '/faq': ['Frequently Asked Questions | KhajurKart', 'Find answers to common questions about KhajurKart products, orders, delivery and gifting.'],
        '/delivery-info': ['Delivery Information | KhajurKart', 'Review KhajurKart delivery information and applicable order details.'],
        '/returns-refunds': ['Returns & Refunds | KhajurKart', 'Review KhajurKart returns and refunds information before placing an order.'],
        '/privacy-policy': ['Privacy Policy | KhajurKart', 'Read how KhajurKart handles information described in its privacy policy.'],
    };
    const [title, description] = pages[path] || ['KhajurKart', 'Shop dates, dry fruits, nuts, spices and gifting selections from KhajurKart.'];
    const schema = path === '/' ? { '@context': 'https://schema.org', '@graph': [
        { '@type': 'Organization', '@id': 'https://www.khajurkart.com/#organization', name: 'KhajurKart', url: 'https://www.khajurkart.com/', logo: 'https://www.khajurkart.com/Logo.png', email: 'khajurkart@gmail.com', telephone: ['+91-9133105000', '+91-9133805000'], sameAs: ['https://www.instagram.com/khajurkart/', 'https://www.facebook.com/profile.php?id=61572011713195'] },
        { '@type': 'WebSite', '@id': 'https://www.khajurkart.com/#website', name: 'KhajurKart', url: 'https://www.khajurkart.com/', publisher: { '@id': 'https://www.khajurkart.com/#organization' } },
        { '@type': 'WebPage', '@id': 'https://www.khajurkart.com/#webpage', url: 'https://www.khajurkart.com/', name: 'KhajurKart | Dates, Dry Fruits & Spices Online', isPartOf: { '@id': 'https://www.khajurkart.com/#website' }, about: { '@id': 'https://www.khajurkart.com/#organization' } }
    ] } : null;
    const query = new URLSearchParams(location.search);
    const category = path === '/products' ? query.get('category') : null;
    const search = path === '/search';
    const canonicalPath = path === '/products' ? '/products' : path === '/search' ? '/search' : path;
    const finalTitle = category ? `${category} | Dates & Dry Fruits | KhajurKart` : search ? 'Search Products | KhajurKart' : title;
    const finalDescription = category ? `Browse ${category.toLowerCase()} in the KhajurKart product catalogue. View current products and their available details.` : search ? 'Search the KhajurKart product catalogue for dates, dry fruits, nuts, spices and gifts.' : description;
    const productRoute = path.startsWith('/product/');
    return <SEO title={productRoute ? 'Product details | KhajurKart' : finalTitle} description={productRoute ? 'View product details, available sizes, current pricing and availability from KhajurKart.' : finalDescription} path={canonicalPath} noindex={privateRoute || search || (!pages[path] && !productRoute)} schema={schema} preserveSchema={productRoute} />;
}

export default App;
