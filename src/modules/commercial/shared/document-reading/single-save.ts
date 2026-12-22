export interface SavedInvoice {
  id: string;
  /** false: la factura quedó guardada, pero sin su archivo. */
  attached: boolean;
}

interface SingleSaveDeps<T> {
  /** Guarda la factura y devuelve su id; lanza si no pudo. */
  save: (data: T) => Promise<string>;
  attach?: (invoiceId: string) => Promise<boolean>;
}

/**
 * Deja guardar una sola vez: devuelve null si ya se está guardando o ya se guardó. Solo se puede
 * volver a intentar si falló el guardado; si falla el adjunto, la factura ya existe.
 */
export function createSingleSave<T>({ save, attach }: SingleSaveDeps<T>) {
  let started = false;

  return (data: T): (() => Promise<SavedInvoice>) | null => {
    if (started) return null;
    started = true;
    return async () => {
      let id: string;
      try {
        id = await save(data);
      } catch (error) {
        started = false;
        throw error;
      }
      const attached = attach ? await attach(id).catch(() => false) : true;
      return { id, attached };
    };
  };
}
