import { CloudinaryImageUploader, type CloudinaryUploadResult } from '../../../../shared/components'

export interface PhotoPickerProps {
  imageUrl: string
  disabled?: boolean
  onUploaded: (result: CloudinaryUploadResult) => void
  onClear: () => void
  onUploadingChange?: (uploading: boolean) => void
}

/**
 * Foto opcional del producto en una zona 4:3. Usa el mismo subidor firmado de Cloudinary
 * (JPG, PNG o WebP hasta 3 MB); solo cambia la presentación.
 */
export function PhotoPicker({ imageUrl, disabled = false, onUploaded, onClear, onUploadingChange }: PhotoPickerProps) {
  return (
    <CloudinaryImageUploader
      variant="tile"
      purpose="sales"
      label="Foto del producto (opcional)"
      hint="JPG, PNG o WebP · se optimiza automáticamente"
      currentImageUrl={imageUrl || null}
      disabled={disabled}
      onUploaded={onUploaded}
      onClear={onClear}
      onUploadingChange={onUploadingChange}
    />
  )
}
