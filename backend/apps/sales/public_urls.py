from django.urls import path

from apps.sales import public_views

app_name = "sales-public"

urlpatterns = [
    path("", public_views.PublicSaleListView.as_view(), name="list"),
    path("<uuid:id>/", public_views.PublicSaleDetailView.as_view(), name="detail"),
]
