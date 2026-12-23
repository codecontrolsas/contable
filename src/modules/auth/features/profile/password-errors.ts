const MESSAGES: Record<string, string> = {
  INVALID_PASSWORD: 'La contraseña actual no es correcta',
  PASSWORD_TOO_SHORT: 'La contraseña nueva es demasiado corta',
  PASSWORD_TOO_LONG: 'La contraseña nueva es demasiado larga',
  CREDENTIAL_ACCOUNT_NOT_FOUND:
    'Tu cuenta no tiene contraseña propia. Usá "Olvidé mi contraseña" en el inicio de sesión para crear una',
  SESSION_EXPIRED: 'Tu sesión venció. Volvé a iniciar sesión para cambiar la contraseña',
};

/** Mensaje en español para el error que devuelve Better Auth al cambiar la contraseña. */
export function changePasswordErrorMessage(code: string | undefined): string {
  return (code && MESSAGES[code]) || 'No se pudo cambiar la contraseña. Probá de nuevo';
}
