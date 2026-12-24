import { UserFacingError } from '@/shared/utils/action-result';

export type DocumentAiErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNSUPPORTED_FILE'
  | 'FILE_TOO_LARGE'
  | 'SCANNED_PDF'
  | 'MODEL_NO_IMAGES'
  | 'UNREADABLE_PDF'
  | 'NOT_READABLE'
  | 'TOO_LONG'
  | 'IMAGE_TOO_LARGE'
  | 'REFUSED'
  | 'FILE_NOT_ACCEPTED'
  | 'ACCOUNT_LIMIT'
  | 'PROVIDER_ERROR';

export const DOCUMENT_AI_MESSAGES: Record<DocumentAiErrorCode, string> = {
  NOT_CONFIGURED: 'La lectura con IA no está configurada para esta empresa.',
  UNSUPPORTED_FILE: 'Subí un PDF o una foto (JPG, PNG o WEBP).',
  FILE_TOO_LARGE: 'El archivo supera los 10 MB.',
  SCANNED_PDF:
    'Este PDF es una imagen escaneada y el proveedor configurado no puede leerlo. Subí una foto de la factura.',
  MODEL_NO_IMAGES:
    'El modelo elegido no lee fotos. Subí el PDF del comprobante o elegí otro modelo en Configuración → Administración → Lectura con IA.',
  UNREADABLE_PDF: 'No se puede abrir el PDF: está dañado o tiene contraseña.',
  NOT_READABLE: 'No se pudieron leer los datos. Probá con una foto más nítida o cargala a mano.',
  TOO_LONG:
    'La factura es demasiado larga para leerla de una vez. Cargala a mano o probá con menos páginas.',
  IMAGE_TOO_LARGE:
    'La imagen es muy pesada para leerla. Probá con una foto de menor resolución o un PDF.',
  REFUSED: 'El modelo rechazó este archivo y no devolvió datos.',
  FILE_NOT_ACCEPTED:
    'El servicio de lectura no pudo procesar este archivo. Probá con otra foto o PDF, o cargala a mano. Si pasa con todos los archivos, avisale al administrador.',
  ACCOUNT_LIMIT:
    'La cuenta del proveedor de IA no tiene crédito disponible o alcanzó su límite de gasto. Avisale al administrador: se revisa en la consola del proveedor.',
  PROVIDER_ERROR: 'El servicio de lectura no respondió. Probá de nuevo en unos minutos.',
};

/** Error de la lectura con IA: el mensaje sale del código y es apto para el usuario. */
export class DocumentAiError extends UserFacingError {
  constructor(readonly code: DocumentAiErrorCode) {
    super(DOCUMENT_AI_MESSAGES[code]);
    this.name = 'DocumentAiError';
  }
}
