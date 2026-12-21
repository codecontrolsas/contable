/**
 * Tipos de documento de EMPRESA y documentos con su PDF subido al storage local.
 * Las keys son fijas para que volver a correr el seed pise los mismos archivos.
 */
import { isS3Provider, storageConfig } from '../../src/shared/config/storage.config';
import { uploadFile } from '../../src/shared/lib/storage';
import { generateCompanyDocumentPath } from '../../src/shared/utils/documentPaths';
import { generateCompanySlug, slugify } from '../../src/shared/utils/slugify';
import type { DemoContext } from './context';
import { d } from './context';

interface DocumentDef {
  fileName: string;
  title: string;
  body: string[];
  uploadedAt: string;
  expiration?: string;
  /** YYYY-MM en documentos mensuales */
  period?: string;
}

interface DocumentTypeDef {
  name: string;
  description: string;
  isMandatory?: boolean;
  hasExpiration?: boolean;
  isMonthly?: boolean;
  isPrivate?: boolean;
  documents: DocumentDef[];
}

const TYPES: DocumentTypeDef[] = [
  {
    name: 'Constancia de inscripción ARCA',
    description: 'Constancia de CUIT con impuestos y actividades',
    isMandatory: true,
    hasExpiration: true,
    // Próxima a vencer
    documents: [{ fileName: 'constancia-arca.pdf', title: 'Constancia de inscripción ARCA', body: ['Condición: IVA Responsable Inscripto', 'Vigencia hasta el 08/01/2027'], uploadedAt: '2026-07-08', expiration: '2027-01-08' }],
  },
  {
    name: 'Contrato social',
    description: 'Estatuto y sus modificaciones',
    isMandatory: true,
    isPrivate: true,
    documents: [{ fileName: 'contrato-social.pdf', title: 'Contrato social', body: ['Capital social: $ 15.000.000', 'Socios: Roberto Martínez y Ana Lucía Torres'], uploadedAt: '2026-01-15' }],
  },
  {
    name: 'Habilitación municipal',
    description: 'Habilitación del local y depósito',
    isMandatory: true,
    hasExpiration: true,
    // Vencida
    documents: [{ fileName: 'habilitacion-municipal.pdf', title: 'Habilitación municipal', body: ['Rubro: venta de materiales y herramientas', 'Venció el 30/11/2026'], uploadedAt: '2026-01-15', expiration: '2026-11-30' }],
  },
  {
    name: 'Póliza de seguro',
    description: 'Seguro integral de comercio',
    hasExpiration: true,
    documents: [{ fileName: 'poliza-seguro-integral.pdf', title: 'Póliza de seguro integral de comercio', body: ['Cobertura: incendio, robo y responsabilidad civil', 'Vigencia hasta el 30/06/2027'], uploadedAt: '2026-07-01', expiration: '2027-06-30' }],
  },
  {
    name: 'Formulario 931',
    description: 'Declaración jurada mensual de cargas sociales',
    isMonthly: true,
    documents: (['2026-10', '2026-11'] as const).map((period) => ({
      fileName: `f931-${period}.pdf`,
      title: 'Formulario 931',
      body: [`Período: ${period}`, 'Aportes y contribuciones de la seguridad social'],
      uploadedAt: period === '2026-10' ? '2026-11-11' : '2026-12-11',
      period,
    })),
  },
  // Sin archivo todavía: sirve para probar la subida
  { name: 'Certificado MiPyME', description: 'Certificado vigente del registro MiPyME', hasExpiration: true, documents: [] },
];

/** PDF de una página, válido y sin dependencias */
function buildPdf(title: string, lines: string[]): Buffer {
  const escape = (s: string) => s.replace(/[\\()]/g, '\\$&');
  const text = [
    `BT /F1 18 Tf 60 770 Td (${escape(title)}) Tj ET`,
    ...lines.map((l, i) => `BT /F1 12 Tf 60 ${735 - i * 20} Td (${escape(l)}) Tj ET`),
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length); // latin1: un carácter = un byte
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/** Sólo se sube a storage local (nunca a un bucket remoto) */
function isLocalStorage(): boolean {
  if (!isS3Provider()) return true;
  return ['localhost', '127.0.0.1', '::1'].includes(new URL(storageConfig.s3.endpoint).hostname);
}

export async function seedCompanyDocuments(ctx: DemoContext) {
  const { db, companyId, userId } = ctx;
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, taxId: true } });
  const companySlug = generateCompanySlug(company.name);
  let canUpload = isLocalStorage();
  if (!canUpload) console.warn('  ! Storage remoto: no se cargan documentos de empresa');

  for (const def of TYPES) {
    const slug = slugify(def.name);
    const type = await db.documentType.create({
      data: {
        companyId,
        name: def.name,
        slug,
        appliesTo: 'COMPANY',
        description: def.description,
        isMandatory: def.isMandatory ?? false,
        hasExpiration: def.hasExpiration ?? false,
        isMonthly: def.isMonthly ?? false,
        isPrivate: def.isPrivate ?? false,
      },
      select: { id: true },
    });

    for (const doc of def.documents) {
      if (!canUpload) break;
      const file = buildPdf(doc.title, [`${company.name} - CUIT ${company.taxId ?? '-'}`, ...doc.body, 'Documento de ejemplo sin validez legal']);
      const documentPath = generateCompanyDocumentPath({ companySlug, documentTypeSlug: slug, period: doc.period, fileName: doc.fileName });
      const folder = documentPath.replace(/\/[^/]+$/, '');
      let key: string;
      try {
        ({ key } = await uploadFile(file, doc.fileName, { folder, useUniqueFilename: false }));
      } catch {
        // Sin MinIO levantado el resto del seed sigue funcionando
        console.warn('  ! No se pudo subir al storage: company_documents queda incompleta');
        canUpload = false;
        break;
      }
      const uploadedAt = d(doc.uploadedAt);
      await db.companyDocument.create({
        data: {
          companyId,
          documentTypeId: type.id,
          state: doc.expiration && d(doc.expiration) < ctx.today ? 'EXPIRED' : 'APPROVED',
          expirationDate: doc.expiration ? d(doc.expiration) : null,
          period: doc.period ?? null,
          documentPath,
          documentKey: key,
          fileName: doc.fileName,
          fileSize: file.length,
          mimeType: 'application/pdf',
          uploadedBy: userId,
          createdAt: uploadedAt,
        },
      });
    }
  }
}
