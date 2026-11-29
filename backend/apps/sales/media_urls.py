from django.urls import path

from apps.sales import views

app_name = "media"

urlpatterns = [
    path("upload-signature/", views.UploadSignatureView.as_view(), name="upload-signature"),
]
