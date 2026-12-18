from django.contrib import admin

from apps.notifications.models import PushSubscription


@admin.register(PushSubscription)
class PushSubscriptionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "notify_new_reservations",
        "notify_active_sales",
        "created_at",
        "updated_at",
    )
    list_filter = ("notify_new_reservations", "notify_active_sales")
    search_fields = ("user__email", "endpoint")
    readonly_fields = (
        "id",
        "user",
        "endpoint",
        "p256dh",
        "auth",
        "user_agent",
        "created_at",
        "updated_at",
    )
    ordering = ("-updated_at",)

    def has_add_permission(self, request):
        return False
