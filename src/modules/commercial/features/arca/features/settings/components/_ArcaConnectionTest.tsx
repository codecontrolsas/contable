'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Plug, XCircle } from 'lucide-react';

import { usePermissions } from '@/shared/hooks/usePermissions';
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';

import { testArcaConnection } from '../actions.server';

/** Prueba la credencial activa contra ARCA (FEDummy + puntos de venta habilitados). */
export function ArcaConnectionTest({ hasActive }: { hasActive: boolean }) {
  const router = useRouter();
  const { hasPermission } = usePermissions();

  const mutation = useMutation({
    mutationFn: testArcaConnection,
    onSettled: () => router.refresh(),
  });

  if (!hasPermission('commercial.arca', 'update')) return null;
  const result = mutation.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          <Plug className="mr-2 h-4 w-4" />
          {mutation.isPending ? 'Probando...' : 'Probar conexión'}
        </Button>
        <span className="text-sm text-muted-foreground">
          {hasActive ? 'Prueba la credencial activa.' : 'Todavía no hay una credencial activa.'}
        </span>
      </div>

      {mutation.isError && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>No se pudo probar la conexión</AlertTitle>
          <AlertDescription>{mutation.error.message}</AlertDescription>
        </Alert>
      )}

      {result && (
        <Alert variant={result.ok ? 'default' : 'destructive'}>
          {result.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
          <AlertTitle>{result.ok ? 'Conexión correcta' : 'La conexión falló'}</AlertTitle>
          <AlertDescription>
            <p className="break-words">{result.detail}</p>
            {result.ok && (
              <p className="mt-1">
                Puntos de venta habilitados para web service:{' '}
                {result.salesPoints.filter((p) => p.enabled).map((p) => p.number).join(', ') || 'ninguno informado'}
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
