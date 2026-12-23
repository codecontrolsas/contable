import { X509Certificate, createPrivateKey } from 'node:crypto';

import forge from 'node-forge';
import moment from 'moment';

import { UserFacingError } from '@/shared/utils/action-result';

/**
 * Lee un certificado X.509 en PEM emitido por ARCA y extrae el CUIT (campo
 * SERIALNUMBER del subject, con formato "CUIT nnnnnnnnnnn"), el vencimiento y el subject.
 */
export function parseCertificate(pem: string): { cuit: string; validTo: Date; subject: string } {
  let cert: X509Certificate;
  try {
    cert = new X509Certificate(pem);
  } catch {
    throw new UserFacingError('El archivo no es un certificado válido en formato PEM (.crt)');
  }

  const match = /SERIALNUMBER=CUIT\s*(\d{11})/i.exec(cert.subject);
  if (!match) {
    throw new UserFacingError('El certificado no contiene un CUIT (SERIALNUMBER=CUIT nnnnnnnnnnn) en su subject');
  }

  return {
    cuit: match[1],
    // validTo viene en inglés y en GMT ("Jun 15 12:00:00 2030 GMT"): se parsea en UTC y con locale 'en'.
    validTo: moment.utc(cert.validTo, 'MMM D HH:mm:ss YYYY', 'en').toDate(),
    subject: cert.subject.replace(/\n/g, ', '),
  };
}

/** Verifica que la clave privada sea la del certificado. Tira un error en español si no. */
export function assertKeyMatchesCertificate(certPem: string, keyPem: string): void {
  let matches: boolean;
  try {
    matches = new X509Certificate(certPem).checkPrivateKey(createPrivateKey(keyPem));
  } catch {
    throw new UserFacingError('No se pudo leer el certificado o la clave privada para verificar que se correspondan');
  }
  if (!matches) {
    throw new UserFacingError('La clave privada no corresponde al certificado cargado');
  }
}

/**
 * Genera una clave RSA 2048 y un CSR (SHA-256) para pedir el certificado en ARCA.
 * Subject: C=AR, O=empresa, CN=alias, serialNumber=CUIT <cuit>.
 */
export function generateKeyAndCsr(p: {
  cuit: string;
  companyName: string;
  alias: string;
}): { keyPem: string; csrPem: string } {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048 });
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = keys.publicKey;
  csr.setSubject([
    { name: 'countryName', value: 'AR' },
    { name: 'organizationName', value: p.companyName },
    { name: 'commonName', value: p.alias },
    { name: 'serialNumber', value: `CUIT ${p.cuit}` },
  ]);
  csr.sign(keys.privateKey, forge.md.sha256.create());

  return {
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
    csrPem: forge.pki.certificationRequestToPem(csr),
  };
}
