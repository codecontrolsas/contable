import 'server-only';

import tls from 'node:tls';

import { Afip } from 'afip.ts';
import moment from 'moment';

import { logger } from '@/shared/lib/logger';
import { prisma } from '@/shared/lib/prisma';

import { decryptSecret } from './crypto';
import { isTicketUsable } from './ticket';

export { isTicketUsable };

// El WSFE de producción (servicios1.afip.gov.ar) negocia DHE con claves de
// 1024 bits, que OpenSSL 3 rechaza con "dh key too small" cuando el nivel de
// seguridad es >= 2 (p. ej. contenedores Debian/Ubuntu). afip.ts no permite
// pasar opciones TLS, así que se excluye DHE de los ciphers por defecto del
// proceso: ARCA cae a ECDHE/RSA y el resto de los servicios no se ven
// afectados (ECDHE sigue siendo la primera opción).
if (!tls.DEFAULT_CIPHERS.includes(':!DHE')) {
  tls.DEFAULT_CIPHERS = `${tls.DEFAULT_CIPHERS}:!DHE`;
}

export class ArcaNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArcaNotConfiguredError';
  }
}

export type ArcaServiceKind = 'wsfe' | 'ws_sr_constancia_inscripcion';

type AfipCredentials = NonNullable<ConstructorParameters<typeof Afip>[0]['credentials']>;

/**
 * Lee la credencial activa de la empresa (con certificado ya cargado) y
 * descifra el certificado y la clave privada.
 */
export async function getActiveArcaConfig(companyId: string): Promise<{
  credentialId: string;
  cuit: number;
  cert: string;
  key: string;
  production: boolean;
}> {
  const credential = await prisma.arcaCredential.findFirst({
    where: { companyId, isActive: true, certificate: { not: null } },
    select: { id: true, cuit: true, certificate: true, privateKey: true, environment: true },
  });

  if (!credential || !credential.certificate) {
    throw new ArcaNotConfiguredError(
      'La empresa no tiene una credencial ARCA activa con certificado. Configurala en Facturación electrónica.',
    );
  }

  let cert: string;
  let key: string;
  try {
    cert = decryptSecret(credential.certificate).toString('utf8');
    key = decryptSecret(credential.privateKey).toString('utf8');
  } catch (error) {
    logger.error('No se pudo descifrar la credencial ARCA', {
      data: { companyId, credentialId: credential.id, error },
    });
    throw new ArcaNotConfiguredError(
      'No se pudo descifrar la credencial ARCA. Verificá ARCA_ENCRYPTION_KEY.',
    );
  }

  const cuit = Number(credential.cuit.replace(/\D/g, ''));
  if (!Number.isFinite(cuit) || cuit <= 0) {
    throw new ArcaNotConfiguredError('El CUIT de la credencial ARCA es inválido');
  }

  return {
    credentialId: credential.id,
    cuit,
    cert,
    key,
    production: credential.environment === 'PRODUCCION',
  };
}

function buildCredentials(token: string, sign: string, expiresAt: Date): AfipCredentials {
  return {
    header: [
      { version: '1.0' },
      {
        source: '',
        destination: '',
        uniqueid: '',
        generationtime: moment(expiresAt).subtract(12, 'hours').toISOString(),
        expirationtime: moment(expiresAt).toISOString(),
      },
    ],
    credentials: { token, sign },
  };
}

type ArcaConfig = Awaited<ReturnType<typeof getActiveArcaConfig>>;

/** Pide un TA nuevo a WSAA (sin escribir en el filesystem). */
async function requestTicket(config: ArcaConfig, service: ArcaServiceKind) {
  const afip = new Afip({
    cuit: config.cuit,
    cert: config.cert,
    key: config.key,
    production: config.production,
    handleTicket: true,
  });
  const svc =
    service === 'ws_sr_constancia_inscripcion'
      ? afip.registerInscriptionProofService
      : afip.electronicBillingService;
  return svc.login();
}

// Evita que dos requests simultáneos pidan dos TA para el mismo servicio (WSAA rechaza
// un login nuevo mientras hay uno vigente: "El CEE ya posee un TA válido").
const inFlightWsfeLogins = new Map<string, Promise<AfipCredentials>>();

async function getWsfeCredentials(config: ArcaConfig): Promise<AfipCredentials> {
  const cached = await prisma.arcaCredential.findUnique({
    where: { id: config.credentialId },
    select: { token: true, sign: true, tokenExpiry: true },
  });
  if (cached?.token && cached.sign && isTicketUsable(cached.tokenExpiry, new Date())) {
    return buildCredentials(cached.token, cached.sign, cached.tokenExpiry as Date);
  }

  const pending = inFlightWsfeLogins.get(config.credentialId);
  if (pending) return pending;

  const login = (async () => {
    const ticket = await requestTicket(config, 'wsfe');
    const expiration = ticket.getExpiration();
    await prisma.arcaCredential.update({
      where: { id: config.credentialId },
      data: { token: ticket.getToken(), sign: ticket.getSign(), tokenExpiry: expiration },
    });
    logger.info('TA de ARCA (WSFE) renovado', {
      data: {
        credentialId: config.credentialId,
        expiresAt: expiration.toISOString(),
        production: config.production,
      },
    });
    return buildCredentials(ticket.getToken(), ticket.getSign(), expiration);
  })();

  inFlightWsfeLogins.set(config.credentialId, login);
  try {
    return await login;
  } finally {
    inFlightWsfeLogins.delete(config.credentialId);
  }
}

/**
 * Crea un cliente `Afip` autenticado para la empresa. El TA de WSFE se reutiliza desde
 * la credencial activa (tokenExpiry con margen de 10 min); el del padrón se pide cada vez, sin caché.
 */
export async function createArcaClient(
  companyId: string,
  service: ArcaServiceKind = 'wsfe',
): Promise<Afip> {
  const config = await getActiveArcaConfig(companyId);

  let credentials: AfipCredentials;
  if (service === 'ws_sr_constancia_inscripcion') {
    const ticket = await requestTicket(config, service);
    credentials = {
      header: ticket.getHeaders(),
      credentials: ticket.getCredentials(),
    };
  } else {
    credentials = await getWsfeCredentials(config);
  }

  return new Afip({
    cuit: config.cuit,
    cert: config.cert,
    key: config.key,
    production: config.production,
    handleTicket: true,
    credentials,
  });
}
