"""Serializers de notificaciones Web Push. Sin lógica de negocio (Regla 1)."""

from rest_framework import serializers


class PushConfigSerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    public_key = serializers.CharField(allow_blank=True)


class PushPreferencesSerializer(serializers.Serializer):
    notify_new_reservations = serializers.BooleanField()
    notify_active_sales = serializers.BooleanField()
    active_subscriptions_count = serializers.IntegerField(min_value=0)


class PushPreferencesUpdateSerializer(serializers.Serializer):
    notify_new_reservations = serializers.BooleanField(required=False)
    notify_active_sales = serializers.BooleanField(required=False)


class PushSubscriptionKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(max_length=255)
    auth = serializers.CharField(max_length=255)


class PushSubscriptionCreateSerializer(serializers.Serializer):
    endpoint = serializers.CharField(max_length=500)
    keys = PushSubscriptionKeysSerializer()
    user_agent = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    notify_new_reservations = serializers.BooleanField(required=False)
    notify_active_sales = serializers.BooleanField(required=False)


class PushSubscriptionSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    endpoint = serializers.CharField()
    notify_new_reservations = serializers.BooleanField()
    notify_active_sales = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    updated_at = serializers.DateTimeField()


class PushSubscriptionDeleteSerializer(serializers.Serializer):
    endpoint = serializers.CharField(max_length=500, required=False)
