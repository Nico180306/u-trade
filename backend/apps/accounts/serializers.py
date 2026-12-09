"""Validación de formato y serialización. Sin reglas de negocio (viven en services.py)."""

from rest_framework import serializers

from apps.accounts.models import OTPPurpose, User


def _password_field() -> serializers.CharField:
    return serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128, style={"input_type": "password"}
    )


class UserMeSerializer(serializers.ModelSerializer):
    is_email_verified = serializers.BooleanField(read_only=True)
    is_uisek_verified = serializers.BooleanField(read_only=True)
    is_seller = serializers.BooleanField(
        read_only=True, help_text="True si el usuario tiene un SellerProfile activo."
    )
    seller_profile_id = serializers.UUIDField(
        read_only=True, allow_null=True, help_text="ID del SellerProfile activo o null."
    )

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "full_name",
            "phone_number",
            "avatar_url",
            "email_verified_at",
            "uisek_email",
            "uisek_email_verified_at",
            "is_email_verified",
            "is_uisek_verified",
            "is_seller",
            "seller_profile_id",
            "is_staff",
            "created_at",
        ]
        read_only_fields = fields


class ProfileUpdateSerializer(serializers.Serializer):
    """El avatar se valida contra Cloudinary en services (INVALID_MEDIA_ASSET)."""

    full_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    avatar_url = serializers.CharField(
        max_length=500, required=False, allow_blank=True, allow_null=True
    )
    avatar_public_id = serializers.CharField(
        max_length=255, required=False, allow_blank=True, allow_null=True
    )


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = _password_field()
    full_name = serializers.CharField(
        max_length=150,
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        error_messages={
            "required": "Ingresa tu nombre completo.",
            "blank": "Ingresa tu nombre completo.",
            "null": "Ingresa tu nombre completo.",
        },
    )
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    accept_terms = serializers.BooleanField()
    accept_privacy = serializers.BooleanField()


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = _password_field()


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    new_password = _password_field()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = _password_field()
    new_password = _password_field()


class AccountDeleteSerializer(serializers.Serializer):
    current_password = _password_field()


class OTPCodeSerializer(serializers.Serializer):
    code = serializers.RegexField(
        r"^\d{6}$",
        max_length=6,
        error_messages={"invalid": "El código debe tener exactamente 6 dígitos."},
    )


class OTPRequestResponseSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(choices=OTPPurpose.choices, read_only=True)
    target_email = serializers.EmailField(read_only=True)
    expires_at = serializers.DateTimeField(read_only=True)
