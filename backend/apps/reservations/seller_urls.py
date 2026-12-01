from django.urls import path

from apps.reservations import views

app_name = "seller-reservations"

urlpatterns = [
    path("<uuid:id>/release/", views.SellerReservationReleaseView.as_view(), name="release"),
]
