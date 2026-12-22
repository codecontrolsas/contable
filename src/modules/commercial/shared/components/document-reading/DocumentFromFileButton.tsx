import Link from 'next/link';
import { FileUp } from 'lucide-react';
import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { Button } from '@/shared/components/ui/button';

interface DocumentFromFileButtonProps {
  href: string;
  /** Hay un proveedor de IA configurado y usable para la empresa. */
  configured: boolean;
}

/** "Cargar desde archivo": habilitado con IA configurada; si no, deshabilitado con la salida a la configuración. */
export function DocumentFromFileButton({ href, configured }: DocumentFromFileButtonProps) {
  if (configured) {
    return (
      <Button asChild variant="outline">
        <Link href={href}>
          <FileUp className="mr-2 h-4 w-4" />
          Cargar desde archivo
        </Link>
      </Button>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button variant="outline" disabled>
        <FileUp className="mr-2 h-4 w-4" />
        Cargar desde archivo
      </Button>
      <PermissionGuard
        module="company.general.users"
        action="update"
        fallback={
          <p className="text-xs text-muted-foreground">
            Pedile a un administrador que configure la lectura con IA.
          </p>
        }
      >
        <Link
          href="/dashboard/company/document-ai"
          className="text-xs text-primary underline-offset-4 hover:underline"
        >
          Configurá la lectura con IA
        </Link>
      </PermissionGuard>
    </div>
  );
}
