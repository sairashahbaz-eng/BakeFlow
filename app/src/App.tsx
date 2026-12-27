import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout.tsx";
import { AuthProvider } from "./lib/auth-context.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { CartCheckoutPage } from "./pages/CartCheckoutPage.tsx";
import { CatalogPage } from "./pages/CatalogPage.tsx";
import { CustomRequestPage } from "./pages/CustomRequestPage.tsx";
import { DashboardPage } from "./pages/DashboardPage.tsx";
import { DemosPage } from "./pages/DemosPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { OwnerOrdersPage } from "./pages/OwnerOrdersPage.tsx";
import { OwnerPaymentsPage } from "./pages/OwnerPaymentsPage.tsx";
import { OwnerReportsPage } from "./pages/OwnerReportsPage.tsx";
import { OwnerRequestsPage } from "./pages/OwnerRequestsPage.tsx";
import { ProductDetailPage } from "./pages/ProductDetailPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { RequestTrackPage } from "./pages/RequestTrackPage.tsx";
import { SetupPage } from "./pages/SetupPage.tsx";
import { DemoCheckoutPage } from "./pages/DemoCheckoutPage.tsx";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage.tsx";
import { ResetPasswordPage } from "./pages/ResetPasswordPage.tsx";
import { VerifyEmailPage } from "./pages/VerifyEmailPage.tsx";
import { EmailSettingsPage } from "./pages/EmailSettingsPage.tsx";
import { StorefrontPage } from "./pages/StorefrontPage.tsx";
import { TrackOrderPage } from "./pages/TrackOrderPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/demos" element={<DemosPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/dashboard/catalog" element={<CatalogPage />} />
            <Route path="/dashboard/orders" element={<OwnerOrdersPage />} />
            <Route path="/dashboard/payments" element={<OwnerPaymentsPage />} />
            <Route path="/dashboard/reports" element={<OwnerReportsPage />} />
            <Route path="/dashboard/requests" element={<OwnerRequestsPage />} />
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/dashboard/email" element={<EmailSettingsPage />} />
            <Route path="/checkout/demo" element={<DemoCheckoutPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/store/:slug" element={<StorefrontPage />} />
            <Route path="/store/:slug/products/:id" element={<ProductDetailPage />} />
            <Route path="/store/:slug/cart" element={<CartCheckoutPage />} />
            <Route path="/store/:slug/checkout" element={<CartCheckoutPage />} />
            <Route path="/store/:slug/custom" element={<CustomRequestPage />} />
            <Route path="/request" element={<RequestTrackPage />} />
            <Route path="/track" element={<TrackOrderPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
