"""Genera un par de llaves VAPID (P-256) en formato URL-safe base64 sin padding para Render."""

import base64

from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from django.core.management.base import BaseCommand
from py_vapid import Vapid


def generate_vapid_keypair() -> tuple[str, str]:
    """Devuelve `(public_key, private_key)` en base64url sin padding.

    - `public_key`: punto EC no comprimido (65 bytes, 87 chars), listo para `applicationServerKey`.
    - `private_key`: escalar privado (32 bytes, 43 chars), aceptado por `pywebpush` / `py_vapid`.
    """
    vapid = Vapid()
    vapid.generate_keys()
    raw_public = vapid.public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    raw_private = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
    public_key = base64.urlsafe_b64encode(raw_public).rstrip(b"=").decode("ascii")
    private_key = base64.urlsafe_b64encode(raw_private).rstrip(b"=").decode("ascii")
    return public_key, private_key


class Command(BaseCommand):
    help = "Genera un par VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY para Web Push (listo para Render)."

    def handle(self, *args, **options):
        public_key, private_key = generate_vapid_keypair()
        self.stdout.write(f"VAPID_PUBLIC_KEY={public_key}")
        self.stdout.write(f"VAPID_PRIVATE_KEY={private_key}")
        self.stdout.write("VAPID_CLAIMS_SUBJECT=mailto:no-reply@utrade-uisek.me")
