from django.urls import path

from apps.sales import views

app_name = "sales"

urlpatterns = [
    path("", views.SaleListCreateView.as_view(), name="list-create"),
    path("<uuid:id>/", views.SaleDetailView.as_view(), name="detail"),
    path("<uuid:id>/publish/", views.SalePublishView.as_view(), name="publish"),
    path("<uuid:id>/cancel/", views.SaleCancelView.as_view(), name="cancel"),
    path("<uuid:id>/duplicate/", views.SaleDuplicateView.as_view(), name="duplicate"),
    path("<uuid:id>/items/", views.SaleItemListCreateView.as_view(), name="items"),
    path("<uuid:id>/items/<uuid:item_id>/", views.SaleItemDetailView.as_view(), name="item"),
    path(
        "<uuid:id>/items/<uuid:item_id>/adjust-stock/",
        views.SaleItemAdjustStockView.as_view(),
        name="item-adjust-stock",
    ),
]
