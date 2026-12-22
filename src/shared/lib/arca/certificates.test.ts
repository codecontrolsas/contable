import forge from 'node-forge';
import { describe, expect, it } from 'vitest';

import {
  assertKeyMatchesCertificate,
  generateKeyAndCsr,
  parseCertificate,
} from './certificates';

/** Genera un par de claves y un certificado autofirmado con serialNumber = "CUIT <cuit>". */
function makeSelfSigned(cuit: string, validTo: Date) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(validTo.getTime() - 365 * 24 * 3600 * 1000);
  cert.validity.notAfter = validTo;
  const attrs = [
    { name: 'countryName', value: 'AR' },
    { name: 'organizationName', value: 'Empresa Test' },
    { name: 'commonName', value: 'test-alias' },
    { name: 'serialNumber', value: `CUIT ${cuit}` },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return {
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
  };
}

describe('parseCertificate', () => {
  it('extrae el CUIT del serialNumber y la fecha de vencimiento', () => {
    const validTo = new Date('2030-06-15T12:00:00Z');
    const { certPem } = makeSelfSigned('20111111112', validTo);
    const parsed = parseCertificate(certPem);
    expect(parsed.cuit).toBe('20111111112');
    // X.509 guarda segundos, no milisegundos.
    expect(parsed.validTo.getTime()).toBe(validTo.getTime());
    expect(parsed.subject).toContain('20111111112');
  });

  it('tira un error en español si el PEM no es un certificado', () => {
    expect(() => parseCertificate('no es un pem')).toThrow(/certificado/i);
  });
});

describe('assertKeyMatchesCertificate', () => {
  it('no tira si la clave corresponde al certificado', () => {
    const { certPem, keyPem } = makeSelfSigned('20111111112', new Date('2030-01-01T00:00:00Z'));
    expect(() => assertKeyMatchesCertificate(certPem, keyPem)).not.toThrow();
  });

  it('tira "no corresponde" con la clave de otro par', () => {
    const a = makeSelfSigned('20111111112', new Date('2030-01-01T00:00:00Z'));
    const b = makeSelfSigned('20111111112', new Date('2030-01-01T00:00:00Z'));
    expect(() => assertKeyMatchesCertificate(a.certPem, b.keyPem)).toThrow(/no corresponde/);
  });
});

describe('generateKeyAndCsr', () => {
  it('genera un CSR válido con subject C=AR, O, CN=alias y serialNumber=CUIT <cuit>', () => {
    const { keyPem, csrPem } = generateKeyAndCsr({
      cuit: '20111111112',
      companyName: 'Mi Empresa SA',
      alias: 'contable-prod',
    });
    expect(keyPem).toContain('PRIVATE KEY');
    const csr = forge.pki.certificationRequestFromPem(csrPem);
    expect(csr.verify()).toBe(true);
    // forge.getField no resuelve 'serialNumber' (quirk): se busca por el OID 2.5.4.5.
    expect(csr.subject.attributes.find((attr) => attr.type === '2.5.4.5')?.value).toBe('CUIT 20111111112');
    expect(csr.subject.getField('CN')?.value).toBe('contable-prod');
    expect(csr.subject.getField('O')?.value).toBe('Mi Empresa SA');
    expect(csr.subject.getField('C')?.value).toBe('AR');
  });
});
