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

type TicketKind = 'wsfe' | 'padron';

interface StoredTicket {
  token: string | null;
  sign: string | null;
  expiry: Date | null;
}

/** Lee el TA guardado en la credencial (WSFE: token/sign/tokenExpiry; padrón: padron*). */
async function readStoredTicket(credentialId: string, kind: TicketKind): Promise<StoredTicket> {
  const row = await prisma.arcaCredential.findUnique({
    where: { id: credentialId },
    select: {
      token: true,
      sign: true,
      tokenExpiry: true,
      padronToken: true,
      padronSign: true,
      padronTokenExpiry: true,
    },
  });
  if (!row) return { token: null, sign: null, expiry: null };
  return kind === 'wsfe'
    ? { token: row.token, sign: row.sign, expiry: row.tokenExpiry }
    : { token: row.padronToken, sign: row.padronSign, expiry: row.padronTokenExpiry };
}

async function storeTicket(
  credentialId: string,
  kind: TicketKind,
  ticket: { token: string; sign: string; expiry: Date },
): Promise<void> {
  await prisma.arcaCredential.update({
    where: { id: credentialId },
    data:
      kind === 'wsfe'
        ? { token: ticket.token, sign: ticket.sign, tokenExpiry: ticket.expiry }
        : { padronToken: ticket.token, padronSign: ticket.sign, padronTokenExpiry: ticket.expiry },
  });
}

function toUsableCredentials(stored: StoredTicket): AfipCredentials | null {
  if (stored.token && stored.sign && isTicketUsable(stored.expiry, new Date())) {
    return buildCredentials(stored.token, stored.sign, stored.expiry as Date);
  }
  return null;
}

/** WSAA rechaza un login nuevo mientras exista un TA vigente para el mismo servicio. */
function isAlreadyAuthenticated(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /ya posee un TA v[aá]lido|alreadyAuthenticated/i.test(message);
}

// Evita que dos requests simultáneos del mismo proceso pidan dos TA para el mismo servicio.
const inFlightLogins = new Map<string, Promise<AfipCredentials>>();

/**
 * Devuelve el TA guardado si sigue vigente (margen 10 min); si no, pide uno nuevo a WSAA y
 * lo persiste. Como WSAA no emite un segundo TA mientras hay uno vigente, el TA se guarda
 * tanto para WSFE como para el padrón.
 */
async function getTicketCredentials(
  config: ArcaConfig,
  service: ArcaServiceKind,
): Promise<AfipCredentials> {
  const kind: TicketKind = service === 'wsfe' ? 'wsfe' : 'padron';

  const cached = toUsableCredentials(await readStoredTicket(config.credentialId, kind));
  if (cached) return cached;

  const flightKey = `${config.credentialId}:${kind}`;
  const pending = inFlightLogins.get(flightKey);
  if (pending) return pending;

  const login = (async () => {
    // Otro proceso pudo haber renovado el TA mientras esperábamos: se vuelve a leer antes de ir a WSAA.
    const fresh = toUsableCredentials(await readStoredTicket(config.credentialId, kind));
    if (fresh) return fresh;

    try {
      const ticket = await requestTicket(config, service);
      const expiry = ticket.getExpiration();
      await storeTicket(config.credentialId, kind, {
        token: ticket.getToken(),
        sign: ticket.getSign(),
        expiry,
      });
      logger.info(`TA de ARCA (${service}) renovado`, {
        data: {
          credentialId: config.credentialId,
          expiresAt: expiry.toISOString(),
          production: config.production,
        },
      });
      return buildCredentials(ticket.getToken(), ticket.getSign(), expiry);
    } catch (error) {
      if (isAlreadyAuthenticated(error)) {
        const stored = toUsableCredentials(await readStoredTicket(config.credentialId, kind));
        if (stored) return stored;
        throw new Error(
          'ARCA indica que ya existe un ticket de acceso vigente para este servicio, pero no está guardado en el sistema. Reintentá cuando venza (hasta 12 horas) o generá un certificado nuevo.',
        );
      }
      throw error;
    }
  })();

  inFlightLogins.set(flightKey, login);
  try {
    return await login;
  } finally {
    inFlightLogins.delete(flightKey);
  }
}

/**
 * Crea un cliente `Afip` autenticado para la empresa. El TA (WSFE o padrón) se reutiliza desde
 * la credencial activa mientras siga vigente (margen de 10 min).
 */
export async function createArcaClient(
  companyId: string,
  service: ArcaServiceKind = 'wsfe',
): Promise<Afip> {
  const config = await getActiveArcaConfig(companyId);

  const credentials = await getTicketCredentials(config, service);

  return new Afip({
    cuit: config.cuit,
    cert: config.cert,
    key: config.key,
    production: config.production,
    handleTicket: true,
    credentials,
  });
}
