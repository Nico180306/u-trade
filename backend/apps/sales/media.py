"""Firma de subidas y validación de imágenes de Cloudinary.

Cloudinary se configura una sola vez con `cloudinary.config(...)` en config/settings/base.py
(lee CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET del entorno). Aquí solo
se lee esa configuración; el API secret nunca sale de este módulo.
"""

import logging
import re
import time
from urllib.parse import unquote, urlparse

import cloudinary
import cloudinary.uploader
from cloudinary.utils import api_sign_request
from django.db import models
from rest_framework import status

from apps.core.exceptions import DomainError

logger = logging.getLogger(__name__)

CLOUDINARY_HOST = "res.cloudinary.com"
UPLOAD_HOST = "api.cloudinary.com"
ROOT_FOLDER = "utrade"


class UploadPurpose(models.TextChoices):
    SALES = "sales", "Imagen de producto de una venta"
    LOGOS = "logos", "Logo del emprendimiento"
    AVATARS = "avatars", "Foto de perfil del usuario"


PURPOSE_FOLDERS = {
    UploadPurpose.SALES.value: f"{ROOT_FOLDER}/sales",
    UploadPurpose.LOGOS.value: f"{ROOT_FOLDER}/logos",
    UploadPurpose.AVATARS.value: f"{ROOT_FOLDER}/avatars",
}
SELLER_ONLY_PURPOSES = frozenset({UploadPurpose.SALES.value, UploadPurpose.LOGOS.value})
ALLOWED_FORMATS = "jpg,png,webp"
MAX_FILE_SIZE_BYTES = 3 * 1024 * 1024  # 3 MB
AVATAR_MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024  # 1 MB (recorte 512×512)
PURPOSE_MAX_FILE_SIZE_BYTES = {
    UploadPurpose.SALES.value: MAX_FILE_SIZE_BYTES,
    UploadPurpose.LOGOS.value: MAX_FILE_SIZE_BYTES,
    UploadPurpose.AVATARS.value: AVATAR_MAX_FILE_SIZE_BYTES,
}
MAX_URL_LENGTH = 500
MAX_PUBLIC_ID_LENGTH = 255

# utrade/<carpeta>/<nombre>: solo letras, números, guion y guion bajo (sin "..", sin espacios).
_PUBLIC_ID_RE = re.compile(rf"^{ROOT_FOLDER}(/[A-Za-z0-9_-]+)+$")


def _invalid_asset(message: str) -> DomainError:
    return DomainError(
        "INVALID_MEDIA_ASSET",
        message,
        status_code=status.HTTP_400_BAD_REQUEST,
    )


def validate_cloudinary_asset(
    image_url: str,
    image_public_id: str,
    *,
    expected_folder: str | None = None,
) -> None:
    """Valida que la imagen provenga de NUESTRO cloud de Cloudinary y de la carpeta utrade/.

    - Ambos vacíos: se permite (la imagen es opcional, por ejemplo en un borrador o sin avatar).
    - Solo uno de los dos: INVALID_MEDIA_ASSET.
    - image_url debe ser https://res.cloudinary.com/<CLOUDINARY_CLOUD_NAME>/... y contener el
      image_public_id; este debe empezar con utrade/ (o expected_folder/ si se indica) y no
      incluir "..", espacios ni símbolos.
    """
    image_url = image_url or ""
    image_public_id = image_public_id or ""
    if not image_url and not image_public_id:
        return
    if not image_url or not image_public_id:
        raise _invalid_asset("La imagen requiere image_url e image_public_id juntos.")

    cloud_name = cloudinary.config().cloud_name or ""
    if not cloud_name:
        raise DomainError(
            "MEDIA_NOT_CONFIGURED",
            "El servicio de imágenes no está configurado.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    if len(image_url) > MAX_URL_LENGTH or len(image_public_id) > MAX_PUBLIC_ID_LENGTH:
        raise _invalid_asset("La imagen supera la longitud permitida.")
    if not _PUBLIC_ID_RE.match(image_public_id):
        raise _invalid_asset("image_public_id debe estar dentro de la carpeta utrade/.")
    if expected_folder and not image_public_id.startswith(f"{expected_folder}/"):
        raise _invalid_asset(f"image_public_id debe estar dentro de la carpeta {expected_folder}/.")

    try:
        parsed = urlparse(image_url)
        port = parsed.port
    except ValueError as exc:
        raise _invalid_asset("image_url no es una URL válida.") from exc

    if parsed.scheme != "https" or parsed.hostname != CLOUDINARY_HOST:
        raise _invalid_asset("image_url debe ser HTTPS de res.cloudinary.com.")
    if parsed.username or parsed.password or port is not None:
        raise _invalid_asset("image_url no puede incluir credenciales ni puerto.")

    path = unquote(parsed.path)
    if ".." in path or not path.startswith(f"/{cloud_name}/"):
        raise _invalid_asset("image_url no pertenece al cloud de U-Trade.")
    if f"/{image_public_id}" not in path:
        raise _invalid_asset("image_url no corresponde a image_public_id.")


def destroy_cloudinary_asset(public_id: str) -> bool:
    """Elimina un asset en Cloudinary por public_id.

    Se invoca desde `transaction.on_commit()` para limpiar archivos reemplazados o eliminados
    sin retener locks en BD. Cualquier error transitorio queda en logs sin propagar excepciones.
    """
    normalized = (public_id or "").strip()
    if not normalized or not _PUBLIC_ID_RE.match(normalized):
        return False

    config = cloudinary.config()
    if not (config.cloud_name and config.api_key and config.api_secret):
        logger.warning(
            "Cloudinary no configurado; se omite destrucción del asset.",
            extra={"public_id": normalized},
        )
        return False

    try:
        result = cloudinary.uploader.destroy(normalized, invalidate=True)
    except Exception:
        logger.exception(
            "Error al destruir asset en Cloudinary.",
            extra={"public_id": normalized},
        )
        return False

    if isinstance(result, dict) and result.get("result") not in ("ok", "not found"):
        logger.warning(
            "Respuesta inesperada de Cloudinary al destruir asset.",
            extra={"public_id": normalized, "cloudinary_result": result},
        )
        return False
    return True


def generate_cloudinary_upload_signature(user, *, purpose: str) -> dict:
    """Firma una subida directa del navegador a Cloudinary.

    - `avatars`: permitido para cualquier usuario autenticado.
    - `sales` y `logos`: exclusivos para vendedores activos.

    Cloudinary firma TODOS los campos del FormData salvo file, cloud_name, resource_type y
    api_key. Por eso los parámetros firmados viajan aparte, en `upload_params`, construidos a
    partir del MISMO diccionario que se firma: lo firmado y lo enviado no pueden diferir. Los
    datos informativos (upload_url, cloud_name, max_file_size_bytes) quedan fuera. El API secret
    se usa para firmar y jamás se incluye en la respuesta.
    """
    if not (user and user.is_authenticated):
        raise DomainError(
            "NOT_AUTHENTICATED",
            "Debes iniciar sesión.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    folder = PURPOSE_FOLDERS.get(purpose)
    if folder is None:
        raise DomainError(
            "VALIDATION_ERROR",
            "El propósito de la imagen no es válido.",
            details={"purpose": sorted(PURPOSE_FOLDERS)},
        )
    if purpose in SELLER_ONLY_PURPOSES and not user.is_seller:
        raise DomainError(
            "NOT_A_SELLER",
            "Necesitas un perfil de vendedor activo.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    config = cloudinary.config()
    if not (config.cloud_name and config.api_key and config.api_secret):
        raise DomainError(
            "MEDIA_NOT_CONFIGURED",
            "El servicio de imágenes no está configurado.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    params_to_sign = {
        "folder": folder,
        "allowed_formats": ALLOWED_FORMATS,
        "timestamp": int(time.time()),
    }
    signature = api_sign_request(params_to_sign, config.api_secret)
    upload_params = {**params_to_sign, "api_key": config.api_key, "signature": signature}
    return {
        "upload_url": f"https://{UPLOAD_HOST}/v1_1/{config.cloud_name}/image/upload",
        "cloud_name": config.cloud_name,
        "max_file_size_bytes": PURPOSE_MAX_FILE_SIZE_BYTES[purpose],
        "upload_params": upload_params,
    }
