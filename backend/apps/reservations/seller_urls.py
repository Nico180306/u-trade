from django.urls import path

from apps.reservations import pickup_views, views

app_name = "seller-reservations"

urlpatterns = [
    path(
        "validate-pickup/",
        pickup_views.SellerValidatePickupView.as_view(),
        name="validate-pickup",
    ),
    path("<uuid:id>/release/", views.SellerReservationReleaseView.as_view(), name="release"),
]
