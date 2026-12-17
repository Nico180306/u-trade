import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { BootstrapCheckPage } from '../features/auth/pages/BootstrapCheckPage'
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { ProfilePage } from '../features/auth/pages/ProfilePage'
import { RegisterPage } from '../features/auth/pages/RegisterPage'
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage'
import { VerifyEmailPage } from '../features/auth/pages/VerifyEmailPage'
import { HelpPage } from '../features/help/pages/HelpPage'
import { QrSpikePage } from '../features/qr-spike/pages/QrSpikePage'
import { MyReservationsPage } from '../features/reservations/pages/MyReservationsPage'
import { ReservationDetailPage } from '../features/reservations/pages/ReservationDetailPage'
import { BecomeSellerPage } from '../features/seller-onboarding/pages/BecomeSellerPage'
import { PublicSellerProfilePage } from '../features/seller-onboarding/pages/PublicSellerProfilePage'
import { SellerProfilePage } from '../features/seller-onboarding/pages/SellerProfilePage'
import { SellerSaleCreatePage } from '../features/seller-sales/pages/SellerSaleCreatePage'
import { SellerSaleDetailPage } from '../features/seller-sales/pages/SellerSaleDetailPage'
import { SellerSalesPage } from '../features/seller-sales/pages/SellerSalesPage'
import { AppLayout } from './AppLayout'
import { RequireAuth, RequireSeller } from './RouteGuards'
import { FavoritesPage } from '../features/public-discovery/pages/FavoritesPage'
import { PublicSaleDetailPage } from '../features/public-discovery/pages/PublicSaleDetailPage'
import { TodaySalesPage } from '../features/public-discovery/pages/TodaySalesPage'
import { NotFoundPage } from '../shared/pages/NotFoundPage'

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <TodaySalesPage /> },
      { path: '/sales/:id', element: <PublicSaleDetailPage /> },
      // Pública: el invitado también guarda favoritos (en este dispositivo).
      { path: '/favorites', element: <FavoritesPage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/help', element: <HelpPage /> },
      { path: '/sellers/:id', element: <PublicSellerProfilePage /> },
      { path: '/status', element: <BootstrapCheckPage /> },
      { path: '/bootstrap-check', element: <BootstrapCheckPage /> },
      { path: '/spike-qr', element: <QrSpikePage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/verify-email', element: <VerifyEmailPage /> },
          { path: '/become-seller', element: <BecomeSellerPage /> },
          { path: '/my-reservations', element: <MyReservationsPage /> },
          { path: '/my-reservations/:id', element: <ReservationDetailPage /> },
        ],
      },
      {
        element: <RequireSeller />,
        children: [
          { path: '/seller/profile', element: <SellerProfilePage /> },
          { path: '/seller/sales', element: <SellerSalesPage /> },
          { path: '/seller/sales/new', element: <SellerSaleCreatePage /> },
          { path: '/seller/sales/:id', element: <SellerSaleDetailPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
