from django.contrib import admin
from django.urls import include, path

from apps.core.views import LegacyHealthView
from apps.reservations.views import SellerSaleReservationsView
from apps.reviews.views import ReservationReviewCreateView

urlpatterns = [
    path("admin/", admin.site.urls),
    # Alias de compatibilidad del bootstrap; la ruta canónica es /api/v1/health/.
    path("api/health/", LegacyHealthView.as_view(), name="health-legacy"),
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/sellers/", include("apps.sellers.urls")),
    # Ruta del blueprint §8 bajo /seller/sales/, servida por reservations (sales.urls no cambia).
    path(
        "api/v1/seller/sales/<uuid:id>/reservations/",
        SellerSaleReservationsView.as_view(),
        name="seller-sale-reservations",
    ),
    path("api/v1/seller/sales/", include("apps.sales.urls")),
    path("api/v1/sales/", include("apps.sales.public_urls")),
    # Ruta del blueprint §8 bajo /reservations/, servida por reviews (reservations.urls no cambia).
    path(
        "api/v1/reservations/<uuid:id>/review/",
        ReservationReviewCreateView.as_view(),
        name="reservation-review-create",
    ),
    path("api/v1/reservations/", include("apps.reservations.urls")),
    path("api/v1/seller/reservations/", include("apps.reservations.seller_urls")),
    path("api/v1/penalties/", include("apps.penalties.urls")),
    path("api/v1/reports/", include("apps.reports.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/media/", include("apps.sales.media_urls")),
]
