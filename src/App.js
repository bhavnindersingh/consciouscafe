import React, { useState, useEffect, startTransition, lazy, Suspense } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

// Layout — always needed, kept in the main bundle
import Header from "./components/layout/Header/Header";
import Footer from "./components/layout/Footer/Footer";
import ErrorBoundary from "./components/common/ErrorBoundary/ErrorBoundary";

// Product / Cart — homepage + cart are the common first paint, kept eager
import ProductGrid from "./components/products/ProductGrid/ProductGrid";
import Cart from "./components/cart/Cart/Cart";
// Checkout is an always-mounted animated drawer, so it stays eager (its
// enter/exit transition depends on staying in the tree).
import Checkout from "./pages/Checkout/Checkout";
import LANDING_PAGES from "./data/landingPages.json";

// Everything below is route-level code split so it isn't shipped on first load.
const FoodMenuPage = lazy(() => import("./pages/Menu/FoodMenuPage"));
const CategoryPage = lazy(() => import("./pages/Menu/CategoryPage"));
const ProductDetailPage = lazy(() => import("./pages/Products/ProductDetailPage"));
const AboutUs = lazy(() => import("./pages/Info/AboutUs"));
const VisitPage = lazy(() => import("./pages/Info/VisitPage"));
const DeliveryInfo = lazy(() => import("./pages/Info/DeliveryInfo"));
const PrivacyPolicy = lazy(() => import("./pages/Info/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/Info/TermsOfService"));
const FacilitatorAgreement = lazy(() => import("./pages/Info/FacilitatorAgreement"));
const NotFound = lazy(() => import("./pages/NotFound/NotFound"));
const PrintMenuPage = lazy(() => import("./pages/Print/PrintMenuPage"));
const LandingPage = lazy(() => import("./pages/Landing/LandingPage"));

// Conscious Sanctuary — the public calendar, one gathering, and the hosts' side
// (Google sign-in). The old facilitator dashboard's routes redirect to the host page.
const SanctuaryPage = lazy(() => import("./pages/Sanctuary/SanctuaryPage"));
const GatheringPage = lazy(() => import("./pages/Sanctuary/GatheringPage"));
const HostPage = lazy(() => import("./pages/Sanctuary/HostPage"));
const HostProfilePage = lazy(() => import("./pages/Sanctuary/HostProfilePage"));
// Ice bath & Ayurvedic sauna — paid slots (Razorpay); the return page is where Razorpay sends the guest back.
const RestorePage = lazy(() => import("./pages/Wellness/RestorePage"));
const BookedPage = lazy(() => import("./pages/Wellness/BookedPage"));
const PaidPage = lazy(() => import("./pages/Sanctuary/PaidPage"));
// Where Razorpay sends a guest back after paying for a delivery order
const OrderPlacedPage = lazy(() => import("./pages/Order/OrderPlacedPage"));
// Your account — anyone who booked or ordered signs in to see it.
const AccountPage = lazy(() => import("./pages/Account/AccountPage"));

// Minimal, layout-stable fallback (avoids CLS while a chunk loads)
const RouteFallback = () => <div style={{ minHeight: "60vh" }} aria-busy="true" />;

// Context / data
import { AuthProvider } from "./context/AuthContext";
import { CartProvider, useCart } from "./context/CartContext";
import { useDeliveryMenu } from "./hooks/useDeliveryMenu";
import { toSlug } from "./utils/slug";

function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();

  const { cartItems, addToCart, updateQuantity, removeFromCart, clearCart, bagOpen, setBagOpen } = useCart();
  const { items: products, loading: menuLoading, error: menuError } = useDeliveryMenu();

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const isPrintRoute = location.pathname === '/print-menu';

  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  const handleAddToCart = (product) => { addToCart(product); setBagOpen(true); };
  const handleCheckout = () => { setBagOpen(false); setIsCheckoutOpen(true); };
  const handleOrderComplete = () => { clearCart(); setIsCheckoutOpen(false); };
  const handleProductClick = (product) => startTransition(() => navigate(`/product/${toSlug(product.name)}`));

  if (isPrintRoute) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/print-menu" element={<PrintMenuPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div className="App">
      <Header />

      <main role="main" id="main-content">
        <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={
            <ProductGrid products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} />
          } />
          <Route path="/menu" element={
            <FoodMenuPage products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} loading={menuLoading} error={menuError} />
          } />
          <Route path="/menu/food" element={
            <FoodMenuPage products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} loading={menuLoading} error={menuError} initialGroup="food" />
          } />
          <Route path="/menu/drinks" element={
            <FoodMenuPage products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} loading={menuLoading} error={menuError} initialGroup="drinks" />
          } />
          <Route path="/menu/patisserie" element={
            <FoodMenuPage products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} loading={menuLoading} error={menuError} initialGroup="patisserie" />
          } />
          <Route path="/category/:categoryId" element={
            <CategoryPage products={products} onAddToCart={handleAddToCart} onProductClick={handleProductClick} loading={menuLoading} error={menuError} />
          } />
          <Route path="/product/:productId" element={
            <ProductDetailPage products={products} onAddToCart={handleAddToCart} loading={menuLoading} />
          } />
          <Route path="/about" element={<AboutUs />} />
          <Route path="/visit" element={<VisitPage />} />
          {/* /contact was a dummy form page — the real one is /visit (address, hours, map, reach us) */}
          <Route path="/contact" element={<Navigate to="/visit" replace />} />
          <Route path="/delivery" element={<DeliveryInfo />} />
          <Route path="/order/placed" element={<OrderPlacedPage />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms-of-service" element={<TermsOfService />} />
          <Route path="/facilitator-agreement" element={<FacilitatorAgreement />} />
          {LANDING_PAGES.map((p) => (
            <Route
              key={p.slug}
              path={`/${p.slug}`}
              element={
                <LandingPage
                  page={p}
                  products={products}
                  onAddToCart={handleAddToCart}
                  onProductClick={handleProductClick}
                />
              }
            />
          ))}
          <Route path="/sanctuary" element={<SanctuaryPage />} />
          <Route path="/sanctuary/hosts/:hostId" element={<HostProfilePage />} />
          <Route path="/sanctuary/host/*" element={<HostPage />} />
          {/* Booking the ice bath / sauna — above /sanctuary/:id, which is a uuid route */}
          <Route path="/sanctuary/restore" element={<RestorePage />} />
          <Route path="/sanctuary/restore/booked" element={<BookedPage />} />
          <Route path="/sanctuary/paid" element={<PaidPage />} />
          <Route path="/sanctuary/:id" element={<GatheringPage />} />
          {/* The old facilitator dashboard (its tables never existed in this project) */}
          <Route path="/request-facilitator-access" element={<Navigate to="/sanctuary/host" replace />} />
          <Route path="/facilitator-login" element={<Navigate to="/sanctuary/host" replace />} />
          <Route path="/register" element={<Navigate to="/sanctuary/host" replace />} />
          <Route path="/dashboard/*" element={<Navigate to="/sanctuary/host" replace />} />
          {/* Your account; the addresses people try for it */}
          <Route path="/account" element={<AccountPage products={products} />} />
          <Route path="/login" element={<Navigate to="/account" replace />} />
          <Route path="/signin" element={<Navigate to="/account" replace />} />
          <Route path="/profile" element={<Navigate to="/account" replace />} />
          <Route path="/my-account" element={<Navigate to="/account" replace />} />
          {/* Short addresses for organisers — easy to say on WhatsApp or print on a flyer */}
          <Route path="/organiser" element={<Navigate to="/sanctuary/host" replace />} />
          <Route path="/organizer" element={<Navigate to="/sanctuary/host" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>

      <Footer />

      <Cart
        isOpen={bagOpen}
        onClose={() => setBagOpen(false)}
        cartItems={cartItems}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeFromCart}
        onCheckout={handleCheckout}
      />

      <Checkout
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        cartItems={cartItems}
        onOrderComplete={handleOrderComplete}
      />
    </div>
  );
}

function App() {
  return (
    <HelmetProvider>
      <AuthProvider>
        <CartProvider>
          <AppContent />
        </CartProvider>
      </AuthProvider>
    </HelmetProvider>
  );
}

export default App;
