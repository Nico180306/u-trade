"""Formato de entrada y salida de la API de reportes. Sin reglas de negocio (viven en services).

La salida no expone datos del reportante ni de la resolución (gestión exclusiva desde Admin).
"""

from rest_framework import serializers

from apps.reports.models import REASON_MAX_LENGTH, Report, ReportCategory, ReportTargetType


class ReportCreateSerializer(serializers.Serializer):
    target_type = serializers.ChoiceField(choices=ReportTargetType.choices)
    target_id = serializers.UUIDField()
    category = serializers.ChoiceField(choices=ReportCategory.choices)
    reason = serializers.CharField(max_length=REASON_MAX_LENGTH)


class ReportCreatedSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = ["id", "target_type", "target_id", "category", "status", "created_at"]
        read_only_fields = fields
