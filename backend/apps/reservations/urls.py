from django.urls import path

from apps.reservations import views

app_name = "reservations"

urlpatterns = [
    path("", views.ReservationCreateView.as_view(), name="create"),
    path("me/", views.MyReservationsView.as_view(), name="me"),
    path("<uuid:id>/", views.ReservationDetailView.as_view(), name="detail"),
    path("<uuid:id>/cancel/", views.ReservationCancelView.as_view(), name="cancel"),
]
