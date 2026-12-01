from django.urls import path

from apps.penalties import views

app_name = "penalties"

urlpatterns = [
    path("me/", views.MyPenaltiesView.as_view(), name="me"),
    path("<uuid:id>/dispute/", views.StrikeDisputeView.as_view(), name="dispute"),
]
