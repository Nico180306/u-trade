from django.urls import path

from apps.notifications.views import PushConfigView, PushPreferencesView, PushSubscriptionView

app_name = "notifications"

urlpatterns = [
    path("push/config/", PushConfigView.as_view(), name="push-config"),
    path("push/preferences/", PushPreferencesView.as_view(), name="push-preferences"),
    path("push/subscriptions/", PushSubscriptionView.as_view(), name="push-subscriptions"),
]
