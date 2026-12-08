import { describe, expect, it } from 'vitest';
import { ATTACHMENT_MAX_SIZE, validateAttachmentFile } from './attachments';

const MB = 1024 * 1024;

describe('validateAttachmentFile', () => {
  it('acepta un PDF de 1 MB para presupuestos', () => {
    expect(validateAttachmentFile({ name: 'propuesta.pdf', type: 'application/pdf', size: MB }, 'pdf')).toBeNull();
  });

  it('rechaza una imagen en presupuestos', () => {
    expect(validateAttachmentFile({ name: 'foto.jpg', type: 'image/jpeg', size: MB }, 'pdf')).toBe(
      'Solo se permiten archivos PDF',
    );
  });

  it('acepta una imagen en documentos del cliente', () => {
    expect(validateAttachmentFile({ name: 'constancia.jpg', type: 'image/jpeg', size: MB }, 'document')).toBeNull();
  });

  it('rechaza archivos de más de 10 MB', () => {
    expect(ATTACHMENT_MAX_SIZE).toBe(10 * MB);
    expect(validateAttachmentFile({ name: 'grande.pdf', type: 'application/pdf', size: 11 * MB }, 'pdf')).toBe(
      'El archivo supera el máximo de 10 MB',
    );
  });

  it('usa la extensión cuando el navegador no informa el tipo', () => {
    expect(validateAttachmentFile({ name: 'Propuesta.PDF', type: '', size: MB }, 'pdf')).toBeNull();
    expect(validateAttachmentFile({ name: 'Constancia inscripción.png', type: '', size: MB }, 'document')).toBeNull();
  });

  it('rechaza archivos vacíos', () => {
    expect(validateAttachmentFile({ name: 'vacio.pdf', type: 'application/pdf', size: 0 }, 'pdf')).toBe(
      'El archivo está vacío',
    );
  });

  it('rechaza un Word en documentos del cliente', () => {
    expect(
      validateAttachmentFile(
        {
          name: 'nota.docx',
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: MB,
        },
        'document',
      ),
    ).toBe('Solo se permiten archivos PDF, JPG o PNG');
  });
});
