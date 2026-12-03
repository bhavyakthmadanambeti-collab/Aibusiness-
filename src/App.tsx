import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CustomerAuthProvider, useCustomerAuth } from './context/CustomerAuthContext.tsx';
import { PageRoute } from './types/vyapaar.ts';
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  HomePage,
  PricingPage,
  PublicFooter,
  PublicNavbar,
} from './pages/PublicPages.tsx';
import { StorefrontPage } from './pages/StorefrontPage.tsx';
import { CustomerSignInPage } from './pages/CustomerSignInPage.tsx';
import { ForgotPasswordPage, LoginPage, SignUpPage } from './pages/AuthPages.tsx';
import { WorkspaceLayout } from './components/WorkspaceLayout.tsx';
import { AnalyticsPage, DashboardPage } from './pages/DashboardAndAnalytics.tsx';
import { InventoryPage, ProductsPage } from './pages/CatalogAndInventory.tsx';
import { CustomersPage, OrdersPage } from './pages/OrdersAndCustomers.tsx';
import { AssistantPage, SettingsPage } from './pages/AssistantAndSettings.tsx';
import { AdminPortalPage, SubscriptionPage } from './pages/SubscriptionAndAdmin.tsx';
import { OwnerPortalPage } from './pages/OwnerPortalPage.tsx';

const PUBLIC_PAGES: PageRoute[] = [
  'home',
  'shop',
  'about',
  'features',
  'pricing',
  'contact',
  'signup',
  'login',
  'forgot-password',
];

const CUSTOMER_GATED_PAGES: PageRoute[] = [
  'home',
  'shop',
  'about',
  'features',
  'pricing',
  'contact',
];

const AppRouter: React.FC = () => {
  const { user, loading } = useAuth();
  const { customer, loading: customerLoading } = useCustomerAuth();
  const [page, setPage] = useState<PageRoute>('home');

  const navigate = (next: PageRoute) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (page === 'owner-portal') {
    return <OwnerPortalPage onNavigate={navigate} />;
  }

  const isPublic = PUBLIC_PAGES.includes(page);

  if (!isPublic) {
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FDFBF7] dark:bg-[#120D0F] text-sm text-[#6B5B61]">
          Loading VyapaarOS workspace...
        </div>
      );
    }

    if (!user) {
      return (
        <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#120D0F]">
          <PublicNavbar currentPage="login" onNavigate={navigate} />
          <main className="flex-1">
            <LoginPage onNavigate={navigate} />
          </main>
          <PublicFooter onNavigate={navigate} />
        </div>
      );
    }

    return (
      <WorkspaceLayout currentPage={page} onNavigate={navigate}>
        {page === 'dashboard' && <DashboardPage onNavigate={navigate} />}
        {page === 'products' && <ProductsPage />}
        {page === 'inventory' && <InventoryPage />}
        {page === 'orders' && <OrdersPage />}
        {page === 'customers' && <CustomersPage />}
        {page === 'analytics' && <AnalyticsPage />}
        {page === 'assistant' && <AssistantPage />}
        {page === 'settings' && <SettingsPage />}
        {page === 'subscription' && <SubscriptionPage />}
        {page === 'admin' && <AdminPortalPage />}
      </WorkspaceLayout>
    );
  }

  // Mandatory Google Sign-In Gate for Customer Storefront & Shopping Pages
  if (CUSTOMER_GATED_PAGES.includes(page) && !customer && !user) {
    if (customerLoading || loading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FDFBF7] dark:bg-[#120D0F] text-sm text-[#6B5B61] dark:text-[#B7A6AC]">
          Checking Google customer session...
        </div>
      );
    }
    return <CustomerSignInPage onNavigate={navigate} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] dark:bg-[#120D0F] text-[#1C1618] dark:text-[#F6F1EC]">
      <PublicNavbar currentPage={page} onNavigate={navigate} />
      <main className="flex-1">
        {page === 'home' && <HomePage onNavigate={navigate} />}
        {page === 'shop' && <StorefrontPage />}
        {page === 'about' && <AboutPage onNavigate={navigate} />}
        {page === 'features' && <FeaturesPage onNavigate={navigate} />}
        {page === 'pricing' && <PricingPage onNavigate={navigate} />}
        {page === 'contact' && <ContactPage />}
        {page === 'signup' && <SignUpPage onNavigate={navigate} />}
        {page === 'login' && <LoginPage onNavigate={navigate} />}
        {page === 'forgot-password' && <ForgotPasswordPage onNavigate={navigate} />}
      </main>
      <PublicFooter onNavigate={navigate} />
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <CustomerAuthProvider>
          <AppRouter />
        </CustomerAuthProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
