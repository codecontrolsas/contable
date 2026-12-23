'use client';

import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';

interface Props {
  companyId: string;
  companyCuit: string;
}

/** Aviso cuando el CUIT de la empresa falta o no es válido: ARCA no acepta el certificado sin uno correcto. */
export function ArcaCompanyCuitNotice({ companyId, companyCuit }: Props) {
  return (
    <Alert variant="destructive" data-testid="arca-invalid-cuit">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>{companyCuit ? 'El CUIT de la empresa no es válido' : 'La empresa no tiene CUIT cargado'}</AlertTitle>
      <AlertDescription>
        <p>
          {companyCuit
            ? `El CUIT cargado (${companyCuit}) tiene que tener 11 dígitos y el dígito verificador correcto.`
            : 'Para generar o importar un certificado hace falta el CUIT de la empresa.'}{' '}
          <Link href={`/dashboard/companies/${companyId}/edit`} className="font-medium underline">
            Corregir los datos de la empresa
          </Link>{' '}
          (solo el propietario de la empresa puede editarlos).
        </p>
      </AlertDescription>
    </Alert>
  );
}
