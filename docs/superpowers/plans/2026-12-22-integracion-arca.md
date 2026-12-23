# Integración con ARCA (ex AFIP) — Plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDO: usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para ejecutar este plan tarea por tarea. Los pasos usan checkboxes (`- [ ]`).

**Objetivo:** que una factura, NC o ND de venta emitida en un punto de venta electrónico quede autorizada por ARCA con CAE y número oficial al confirmarla, con QR en el PDF y una pantalla para configurar el certificado.

**Arquitectura:**
- El cliente de ARCA vive en `src/shared/lib/arca/`, porque lo usan Comercial (facturas y clientes) y la pantalla de configuración. Usa la librería `afip.ts`, que ya está probada en producción en nahuel-servicios.
- El mapeo factura → pedido WSFE es una función pura, con tests.
- La autorización corre **dentro de la transacción de confirmación**:
  - Al principio reserva el número: lock por punto de venta y tipo, más FECompUltimoAutorizado + 1.
  - Al final pide el CAE.
  - Si ARCA rechaza, se revierte todo y el comprobante queda en BORRADOR, con el motivo a la vista.
- Cada llamado se registra en `arca_requests` fuera de la transacción, así sobrevive a un rollback.

**Tech stack:** Next.js 16 server actions, Prisma 7 + PostgreSQL, `afip.ts@3.2.2` (soap + node-forge), `qrcode`, `@react-pdf/renderer`, vitest.

**Spec:** `docs/superpowers/specs/2026-04-04-facturacion-afip-design.md` (diseño original). Las decisiones de abajo lo reemplazan donde difieren.

## Decisiones

1. **Credenciales: se queda la tabla `ArcaCredential`. No se pasan a campos de `Company` como en nahuel.** Motivos:
   - La tabla ya existe y su migración ya está en el repo, así que no hay datos que mover.
   - Permite tener homologación y producción cargadas a la vez, y pasar de una a otra sin volver a subir nada.
   - El token cacheado queda separado por ambiente, así que nunca se usa uno de homologación contra producción.
   - Los secretos quedan fuera de `Company`, que se lee en todos lados.

   Cambios a la tabla:
   - `isActive`: como mucho una activa por empresa, con índice único parcial.
   - `certificateExpiresAt`.
   - `certificate` pasa a ser nullable: el paso intermedio es "clave generada, esperando el certificado".
   - `cuit` se guarda solo con dígitos.

   Clave y certificado siguen cifrados con AES-256-GCM, usando `ARCA_ENCRYPTION_KEY` (64 caracteres hex).
2. **La app genera la clave privada y el CSR.** El usuario sube el CSR al portal de ARCA y pega o sube el `.crt` que le devuelven. No necesita openssl. También se puede cargar un par certificado + clave que ya tenga.
3. **Confirmar = autorizar.** En un punto de venta con `afipEnabled` no existe "confirmada sin CAE". No hace falta botón de reintento: si falla, sigue en borrador.
4. **Numeración:**
   - En un punto de venta electrónico, el borrador queda con `number = null` y `fullNumber = "0001-BORRADOR"`. El número lo da ARCA al confirmar.
   - En un punto de venta manual se numera igual que hoy.
   - `SalesInvoice.number` pasa a `Int?`. El índice único `(pointOfSaleId, voucherType, number)` admite varios NULL.
5. **Moneda:** la factura siempre se emite en pesos (el dólar es solo moneda de referencia), así que va siempre `MonId = PES` y `MonCotiz = 1`.
6. **Concepto:** sale de las líneas.
   - Todo `PRODUCT`/`COMBO` → 1. Todo `SERVICE` → 2. Mezcla → 3.
   - Con 2 o 3 se mandan `FchServDesde = FchServHasta = issueDate` y `FchVtoPago = dueDate ?? issueDate`.
7. **Fecha de emisión fuera de la ventana de ARCA** (±5 días con concepto 1, ±10 con 2 y 3): se frena con un mensaje claro. No se cambia la fecha sin avisar.
8. **Anular** un comprobante con CAE queda bloqueado ("emití una nota de crédito").
9. **ND/NC automáticas por diferencia de cambio** (recibos): si el punto de venta es electrónico, se autorizan dentro de la misma transacción del recibo.
10. **Ubicación en la UI:** pantalla `/dashboard/commercial/arca` en el sidebar, junto a "Puntos de Venta". Permiso nuevo: `commercial.arca`, mapeado al módulo activable `commercial`.

## Ajustes por el modo "ya emitida" (dev cf64bdc, PR #42)

- Una factura en borrador **que ya tiene CAE** (cargada con `createIssuedInvoice` desde un archivo o a mano) se confirma igual que hoy. No se reserva número ni se pide CAE, aunque el punto de venta sea electrónico. Solo los borradores **sin CAE** de un punto de venta con `afipEnabled` pasan por la autorización (Task 7).
- `createIssuedInvoice` y `updateIssuedInvoice` no se tocan: guardan el número del archivo. La numeración nula (Task 6) aplica solo a `createInvoice` y a la factura que se crea desde un remito.
- El bloqueo al cambiar `afipEnabled` (Task 6) cuenta solo los borradores **sin CAE**.
- Las referencias a números de línea de este plan son de antes de cf64bdc. Ubicar el código por el nombre de la función.

## Global Constraints

- Fechas con `moment`; logs con `logger`, nunca `console.*`; sin `: any`; `Decimal` → `Number()` antes de llegar a un client component.
- `checkPermission()` en cada action, `PermissionGuard` en las páginas y `usePermissions` en los botones.
- No importar entre módulos: lo que comparten Comercial y otros va en `src/shared/lib/arca/`.
- Los archivos del cliente de ARCA empiezan con `import 'server-only';`.
- Textos de UI en español, con el nombre "ARCA". "AFIP" solo como aclaración: "ARCA (ex AFIP)".
- Nunca loguear certificado, clave, token ni sign.
- `npm run check-types` no puede sumar errores respecto de la línea base. Anotala antes de empezar: hoy son 190.
- `npm test` completo en verde al cerrar cada tarea.
- No commitear `.env*`, `AGENTS.md` ni `docs/notas_usuario/`.

## Review Focus

1. **ARCA aprueba pero falla el commit local.** Queda un CAE emitido sin registro. Al reconfirmar hay que recuperar ese CAE desde `arca_requests` + FECompConsultar, nunca emitir otro número. Test en la Task 7.
2. **Dos usuarios confirman a la vez** en el mismo punto de venta y tipo. Hay que serializar con `pg_advisory_xact_lock` y nunca pedir dos veces el mismo número. Test en la Task 7.
3. **CUIT del cliente con guiones, vacío o con DNI de 7 u 8 dígitos.** Tiene que dar el DocTipo y DocNro correctos. Test en la Task 3.
4. **Consumidor final sin documento por encima del tope.** Error claro antes de llamar a ARCA. Test en la Task 3.
5. **El número que da ARCA ya existe localmente** en ese punto de venta (por facturas viejas sin CAE). Mensaje claro y nada de error de constraint. Test en la Task 7.

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/shared/lib/arca/crypto.ts` | `encryptSecret` / `decryptSecret` (AES-256-GCM) |
| `src/shared/lib/arca/certificates.ts` | Parsear el certificado, verificar que corresponda a la clave, generar clave + CSR |
| `src/shared/lib/arca/constants.ts` | Códigos de ARCA: comprobantes, IVA, documentos, condición del receptor, tributos, topes |
| `src/shared/lib/arca/voucher-mapping.ts` | Puro: factura → pedido FECAESolicitar, ventana de fechas, concepto, documento del receptor |
| `src/shared/lib/arca/qr.ts` | Puro: URL del QR (RG 4892) |
| `src/shared/lib/arca/client.server.ts` | Credencial activa, ticket de acceso (TA) cacheado y armado de la instancia `Afip` |
| `src/shared/lib/arca/service.server.ts` | Último autorizado, autorizar, consultar, estado, puntos de venta, padrón y registro en `arca_requests` |
| `src/shared/lib/arca/index.ts` | Exports públicos |
| `src/modules/commercial/features/arca/features/settings/*` | Pantalla de configuración y sus actions |
| `src/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server.ts` | Reservar número y autorizar dentro de la transacción |
| `src/modules/commercial/features/sales/features/invoices/shared/draft-numbering.ts` | Puro: numeración de borradores según el punto de venta |

Se borran `src/modules/commercial/features/arca/{actions.server.ts,services/*}` (la firma era falsa). La lógica de `associated-vouchers.ts` pasa a `voucher-mapping.ts`.

---

### Task 1: Dependencias y cifrado

**Archivos:**
- Modificar: `package.json`
- Crear: `src/shared/lib/arca/crypto.ts`
- Test: `src/shared/lib/arca/crypto.test.ts`
- Modificar: `.env` (solo el local)

**Interfaces que produce:**
- `encryptSecret(plain: Buffer | string): Uint8Array`, con formato iv(12) + tag(16) + datos.
- `decryptSecret(data: Uint8Array): Buffer`.
- Si falta la clave o no tiene 64 caracteres hex, las dos tiran `ArcaEncryptionKeyError`.

- [ ] **Paso 1:** `npm i afip.ts@3.2.2 qrcode node-forge server-only` y `npm i -D @types/qrcode @types/node-forge`. Verificar que `npm ls afip.ts` muestre 3.2.2.
- [ ] **Paso 2:** Escribir los tests en `crypto.test.ts`:
  - `'cifra y descifra ida y vuelta'`: `decryptSecret(encryptSecret('PEM')).toString() === 'PEM'`.
  - `'dos cifrados del mismo texto son distintos'` (IV aleatorio).
  - `'detecta datos alterados'`: cambiar un byte → `toThrow()`.
  - `'sin ARCA_ENCRYPTION_KEY tira ArcaEncryptionKeyError'`, usando `vi.stubEnv`.

  La clave del test es `'a'.repeat(64)`. **Leer la clave en cada llamado, no en el módulo**, para que `vi.stubEnv` funcione.
- [ ] **Paso 3:** `npx vitest run src/shared/lib/arca/crypto.test.ts`. Tiene que FALLAR porque el módulo no existe.
- [ ] **Paso 4:** Implementar con `node:crypto` (`aes-256-gcm`).
- [ ] **Paso 5:** Correr de nuevo. Tiene que PASAR.
- [ ] **Paso 6:** Generar una clave local con `openssl rand -hex 32` y agregar `ARCA_ENCRYPTION_KEY=` al `.env` local. Avisarle al usuario que también tiene que cargarla en producción.
- [ ] **Paso 7:** Commit: `feat(arca): dependencias y cifrado de credenciales`.

### Task 2: Migración de esquema

**Archivos:**
- Modificar: `prisma/schema.prisma` (`ArcaCredential` y `SalesInvoice.number`)
- Crear: `prisma/migrations/<timestamp>_arca_credentials_v2/migration.sql`
- Modificar: los archivos que `check-types` marque por `number` nullable

**Esquema que queda:**
```prisma
model ArcaCredential {
  // …campos existentes…
  certificate          Bytes?                       // null = CSR generado, esperando el .crt
  isActive             Boolean   @default(false) @map("is_active")
  certificateExpiresAt DateTime? @map("certificate_expires_at")
  alias                String?   @db.VarChar(60)    // CN usado en el CSR
}
model SalesInvoice { number Int? /* null = borrador en PV electrónico */ }
```
SQL extra en la migración:
- `CREATE UNIQUE INDEX arca_credentials_one_active ON arca_credentials(company_id) WHERE is_active;`
- `UPDATE arca_credentials SET cuit = regexp_replace(cuit, '\D', '', 'g');`

- [ ] **Paso 1:** Anotar la línea base con `npm run check-types 2>&1 | grep -c "error TS"`.
- [ ] **Paso 2:** Editar el esquema y correr `npx prisma migrate dev --name arca_credentials_v2` contra la base **local** (puerto 5535). Agregar a mano el SQL extra. Correr `npm run db:generate`.
- [ ] **Paso 3:** Correr `npm run check-types` y arreglar cada error nuevo que venga de `number: number | null`:
  - Donde se arma un texto, usar `fullNumber`.
  - Donde se ordena, `orderBy: { number: { sort: 'desc', nulls: 'last' } }`.
  - En `getNextInvoiceNumber` y `exchange-difference-document.ts`, `(last?.number ?? 0) + 1`.
- [ ] **Paso 4:** El conteo de errores tiene que quedar igual a la línea base y `npm test` en verde.
- [ ] **Paso 5:** Commit: `feat(arca): credencial activa, CSR pendiente y número nullable`.

### Task 3: Mapeo puro factura → WSFE

**Archivos:**
- Crear: `src/shared/lib/arca/constants.ts`, `src/shared/lib/arca/voucher-mapping.ts`
- Test: `src/shared/lib/arca/voucher-mapping.test.ts`
- Modificar: `src/modules/commercial/features/fiscal-exports/libro-iva-digital/actions.server.ts`, que importa las constantes del lugar nuevo

**Interfaces que produce:**
```ts
// constants.ts
VOUCHER_TYPE_TO_ARCA_CODE: Record<VoucherType, number | null>  // A 1/2/3, B 6/7/8, C 11/12/13, RECIBO null
VAT_RATE_TO_ARCA_ID: Record<string, number>   // '0'→3 '2.5'→9 '5'→8 '10.5'→4 '21'→5 '27'→6
ARCA_DOC_TYPE = { CUIT: 80, CUIL: 86, DNI: 96, SIN_IDENTIFICAR: 99 }
ARCA_RECEPTOR_IVA_CONDITION: Record<CustomerTaxCondition, number> // RI 1, EXENTO 4, CF 5, MONOTRIBUTISTA 6
PERCEPTION_TO_ARCA_TRIBUTO: Record<PerceptionType, number>      // IVA 6, IIBB 7, MUNICIPAL 8 (confirmar con FEParamGetTiposTributos en homologación)
ARCA_CF_IDENTIFICATION_THRESHOLD = 10_000_000   // RG 5700: verificar el valor vigente
ARCA_DATE_WINDOW_DAYS = { 1: 5, 2: 10, 3: 10 }

// voucher-mapping.ts
type ArcaVoucherInput = {
  voucherType: VoucherType; pointOfSale: number; number: number; issueDate: Date; dueDate: Date | null;
  customer: { taxId: string | null; taxCondition: CustomerTaxCondition };
  lines: { vatRate: number; subtotal: number; vatAmount: number; productType: ProductType }[];
  netNonTaxed: number; netExempt: number; vatAmount: number; total: number;
  perceptions: { type: PerceptionType; rate: number; base: number; amount: number; jurisdiction: string | null }[];
  associated: { voucherType: VoucherType; pointOfSale: number; number: number; issueDate: Date; cuit: string } | null;
}
class ArcaValidationError extends Error {}
resolveReceptorDoc(taxCondition, taxId): { docTipo: number; docNro: number }
resolveConcept(lines): 1 | 2 | 3
assertIssueDateInWindow(issueDate: Date, concept: 1|2|3, today: Date): void   // tira ArcaValidationError
buildWsfeVoucher(input: ArcaVoucherInput, today: Date): WsfeVoucherRequest       // objeto con claves PascalCase de WSFE
```

- [ ] **Paso 1:** Escribir los tests:
  - `resolveReceptorDoc`:
    - `('RESPONSABLE_INSCRIPTO','30-50012345-7')` → `{80, 30500123457}`.
    - `('CONSUMIDOR_FINAL','12.345.678')` → `{96, 12345678}`.
    - `('CONSUMIDOR_FINAL', null)` → `{99, 0}`.
    - `('RESPONSABLE_INSCRIPTO', null)` → `ArcaValidationError`.
  - `resolveConcept`: solo productos → 1, solo servicios → 2, mezcla → 3.
  - `assertIssueDateInWindow`: concepto 1 con 6 días de diferencia → tira error; con 5 → pasa. Concepto 2 con 10 días → pasa.
  - `buildWsfeVoucher`, Factura A con líneas al 21 y al 10,5:
    - `Iva` con 2 alícuotas.
    - `ImpNeto` = suma de `BaseImp`; `ImpIVA` = suma de `Importe`.
    - `ImpTotal = ImpTotConc + ImpNeto + ImpOpEx + ImpIVA + ImpTrib`.
    - `CondicionIVAReceptorId: 1`, `MonId: 'PES'`, `MonCotiz: 1`.
  - `buildWsfeVoucher`, Factura C: sin `Iva`, `ImpIVA: 0`, `ImpNeto = total − ImpTrib`.
  - `buildWsfeVoucher`, redondeo: si la suma de importes de IVA difiere de `vatAmount` en 0,01, el centavo se ajusta en la alícuota de mayor base y `ImpIVA === vatAmount`.
  - `buildWsfeVoucher`, NC B con `associated` → `CbtesAsoc: [{Tipo: 6, PtoVta, Nro, Cuit, CbteFch}]`. NC sin `associated` → `ArcaValidationError` con el texto "requiere la factura original".
  - `buildWsfeVoucher`, con percepción IIBB → `Tributos[0].Id === 7` y `ImpTrib` = suma de las percepciones.
  - `buildWsfeVoucher`, concepto 2 → `FchServDesde`, `FchServHasta` y `FchVtoPago` con formato `YYYYMMDD`.
  - `buildWsfeVoucher`, consumidor final sin documento con `total >= ARCA_CF_IDENTIFICATION_THRESHOLD` → `ArcaValidationError` con el texto "identificar al consumidor final".
- [ ] **Paso 2:** Correrlos. Tienen que FALLAR.
- [ ] **Paso 3:** Implementar. Tomar como referencia el armado de `requestCae` y `resolveDocType` de nahuel-servicios (`src/modules/commercial/shared/afip/service.ts`). Además:
  - Agregar `Tributos` y `ImpTrib`, que nahuel manda en 0.
  - Agregar el concepto calculado y las fechas de servicio.
  - Agregar `Cuit` y `CbteFch` en `CbtesAsoc`.
- [ ] **Paso 4:** Correrlos. Tienen que PASAR. Correr también los tests de `libro-iva-digital`.
- [ ] **Paso 5:** Commit: `feat(arca): mapeo de comprobantes a WSFE`.

### Task 4: Cliente ARCA y certificados

**Archivos:**
- Crear: `src/shared/lib/arca/certificates.ts`, `client.server.ts`, `service.server.ts`, `index.ts`
- Test: `src/shared/lib/arca/certificates.test.ts`, `client.server.test.ts`

**Interfaces que produce:**
```ts
// certificates.ts
parseCertificate(pem: string): { cuit: string; validTo: Date; subject: string }       // CUIT sale de SERIALNUMBER=CUIT nnnnnnnnnnn
assertKeyMatchesCertificate(certPem: string, keyPem: string): void                   // X509Certificate.checkPrivateKey
generateKeyAndCsr(p: { cuit: string; companyName: string; alias: string }): { keyPem: string; csrPem: string } // node-forge, RSA 2048, SHA-256, subject C=AR, O, CN=alias, serialNumber=CUIT <cuit>

// client.server.ts
class ArcaNotConfiguredError extends Error {}
getActiveArcaConfig(companyId: string): Promise<{ credentialId: string; cuit: number; cert: string; key: string; production: boolean }>
isTicketUsable(expiry: Date | null, now: Date): boolean                // margen de 10 min
createArcaClient(companyId: string, service?: 'wsfe' | 'ws_sr_constancia_inscripcion'): Promise<Afip>

// service.server.ts
getLastAuthorized(afip: Afip, ptoVta: number, cbteTipo: number): Promise<number>
authorizeVoucher(afip: Afip, req: WsfeVoucherRequest): Promise<{ approved: boolean; cae?: string; caeExpiry?: Date; observations: string[]; errors: string[] }>
getVoucherInfo(afip: Afip, number: number, ptoVta: number, cbteTipo: number): Promise<{ cae: string; caeExpiry: Date; impTotal: number; docNro: number } | null>
checkArcaStatus(companyId: string): Promise<{ ok: boolean; detail: string }>
getArcaSalesPoints(companyId: string): Promise<{ number: number; enabled: boolean }[]>
lookupTaxpayer(companyId: string, cuit: string): Promise<{ found: boolean; data?: { cuit: string; legalName: string; taxCondition: CustomerTaxCondition; address?: string; city?: string; province?: string; zipCode?: string }; errorMessage?: string }>
logArcaRequest(entry: { companyId: string; invoiceId?: string; method: string; request: object; response: object; cae?: string; result: 'A' | 'R'; observations?: string }): Promise<void>  // usa el prisma global, nunca el tx
```

- [ ] **Paso 1:** Escribir los tests:
  - `parseCertificate`: con un certificado autofirmado que genera el propio test (node-forge, `serialNumber=CUIT 20111111112`), debe devolver `{ cuit: '20111111112' }` y `validTo` correcto.
  - `assertKeyMatchesCertificate`: con una clave de otro par, tira el error "no corresponde".
  - `generateKeyAndCsr`: el CSR se puede parsear (`forge.pki.certificationRequestFromPem`), `verify()` da true y el subject tiene `serialNumber` = `CUIT <cuit>`.
  - `isTicketUsable`: vence en 11 min → true; en 9 min → false; `null` → false.
- [ ] **Paso 2:** Correrlos. Tienen que FALLAR.
- [ ] **Paso 3:** Implementar:
  - `client.server.ts` sigue a `nahuel-servicios/src/modules/commercial/shared/afip/client.ts`, incluido el parche `tls.DEFAULT_CIPHERS` que agrega `:!DHE`.
  - Lee la credencial con `isActive: true` (y `certificate` no null) y guarda el TA en esa misma fila: `token`, `sign`, `tokenExpiry`.
  - El TA del padrón se pide cada vez, sin caché.
  - En `service.server.ts`, **verificar los nombres reales de los métodos** en `node_modules/afip.ts/dist/**/*.d.ts`: `getLastVoucher`, `createVoucher`, `getVoucherInfo`, `getServerStatus`, `getSalesPoints`, `registerInscriptionProofService.getTaxpayerDetails`.
  - Para autorizar se usa `createVoucher` **con número explícito**, no `createNextVoucher`, porque el número ya viene reservado.
- [ ] **Paso 4:** Correrlos. Tienen que PASAR.
- [ ] **Paso 5:** Commit: `feat(arca): cliente WSAA/WSFE con afip.ts y manejo de certificados`.

### Task 5: Pantalla de configuración de ARCA

**Archivos:**
- Crear: `src/modules/commercial/features/arca/features/settings/{ArcaSettings.tsx, actions.server.ts, index.ts}`
- Crear: `components/{_ArcaCredentialCard.tsx, _ArcaCsrWizard.tsx, _ArcaCertificateUpload.tsx, _ArcaConnectionTest.tsx, _ArcaRequestsTable.tsx}`
- Crear: `src/app/(core)/dashboard/commercial/arca/page.tsx`
- Modificar: `src/shared/lib/permissions/constants.ts` (`'commercial.arca'` con label "ARCA (Factura electrónica)" y grupo comercial)
- Modificar: `src/shared/lib/modules/constants.ts` (`PERMISSION_MODULE_MAP['commercial.arca'] = 'commercial'`) y su test
- Modificar: `src/shared/components/layout/_AppSidebar.tsx` (ítem "ARCA" debajo de "Puntos de Venta")
- Borrar: `src/modules/commercial/features/arca/{actions.server.ts, services/, features/credentials/}`
- Test: `src/modules/commercial/features/arca/features/settings/actions.server.test.ts`

**Interfaces que produce:** server actions, cada una con `checkPermission('commercial.arca', …)`:
```ts
getArcaSettings(): Promise<{ credentials: { id; environment; cuit; alias; isActive; status: 'PENDING_CERT' | 'READY' | 'EXPIRED'; certificateExpiresAt; hasValidToken }[]; recentRequests: ArcaRequestRow[] }>
generateArcaCsr(input: { environment: 'HOMOLOGACION' | 'PRODUCCION'; alias: string }): Promise<{ credentialId: string; csrPem: string }>   // CUIT = company.taxId solo con dígitos
uploadArcaCertificate(input: { credentialId: string; certificatePem: string }): Promise<void>     // parsea, verifica que el CUIT coincida y que corresponda a la clave
importArcaKeyPair(input: { environment; certificatePem: string; privateKeyPem: string }): Promise<{ credentialId: string }>
activateArcaCredential(id: string): Promise<void>   // en una transacción: apaga las demás y prende esta
deleteArcaCredential(id: string): Promise<void>     // con where { id, companyId }
testArcaConnection(): Promise<{ ok: boolean; detail: string; salesPoints: { number: number; enabled: boolean }[] }>
```

- [ ] **Paso 1:** Escribir los tests de las actions, con prisma falso y `vi.mock` de permisos y empresa, como en `src/modules/dashboard/actions.server.test.ts`:
  - `uploadArcaCertificate` rechaza un certificado de otro CUIT: `'El certificado es del CUIT …'`.
  - `activateArcaCredential` deja una sola activa.
  - `deleteArcaCredential` de otra empresa → `'Credencial no encontrada'`.
  - `generateArcaCsr` sin CUIT en la empresa → `'Cargá el CUIT de la empresa'`.
- [ ] **Paso 2:** Correrlos. Tienen que FALLAR.
- [ ] **Paso 3:** Implementar las actions.
- [ ] **Paso 4:** Correrlos. Tienen que PASAR.
- [ ] **Paso 5:** Armar la UI. Usar shadcn, que se vea bien en mobile, `useMutation` + `toast` y `AlertDialog` para borrar. Estructura:
  - Arriba, una tarjeta por ambiente con su estado, vencimiento del certificado (en amarillo si faltan menos de 30 días) y los botones "Activar", "Probar conexión" y "Eliminar".
  - Asistente de 3 pasos:
    1. "Generar solicitud", que descarga `arca-<alias>.csr`.
    2. Instrucciones para subirla en ARCA → Administración de Certificados Digitales y asociar el servicio "wsfe" (y "ws_sr_constancia_inscripcion" para el padrón).
    3. Pegar o subir el `.crt`.
  - Una opción secundaria "Ya tengo certificado y clave".
  - Abajo, la tabla con los últimos 50 pedidos de `arca_requests`.
- [ ] **Paso 6:** Probar en el navegador local (sin certificado real): generar el CSR, ver la tarjeta "Esperando certificado" y el estado de error de "Probar conexión". Revisar que no haya errores en consola.
- [ ] **Paso 7:** Commit: `feat(arca): pantalla de configuración con CSR y certificados`.

### Task 6: Numeración de borradores y punto de venta electrónico

**Archivos:**
- Crear: `src/modules/commercial/features/sales/features/invoices/shared/draft-numbering.ts` (+ `.test.ts`)
- Modificar: `createInvoice` (`invoices/list/actions.server.ts:557`), la creación de factura desde remito (`delivery-notes/list/actions.server.ts:730`) y `updatePointOfSale` (`points-of-sale/list/actions.server.ts:~200`)
- Modificar: `_PointOfSaleForm.tsx` (switch deshabilitado sin credencial activa, con un link a la pantalla de ARCA)

**Interfaces que produce:** `resolveDraftNumbering(pos: { number: number; afipEnabled: boolean }, lastNumber: number | null): { number: number | null; fullNumber: string }`

- [ ] **Paso 1:** Escribir los tests:
  - Punto de venta electrónico → `{ number: null, fullNumber: '0003-BORRADOR' }`.
  - Punto de venta manual con `lastNumber` 41 → `{ 42, '0003-00000042' }`.
  - Punto de venta manual con `null` → número 1.
  - Test de action: `updatePointOfSale` que cambia `afipEnabled` con borradores → error `'Confirmá o eliminá los borradores de este punto de venta antes de cambiar la facturación electrónica'`.
- [ ] **Paso 2:** Correrlos. Tienen que FALLAR.
- [ ] **Paso 3:** Implementar y usar la función en los dos lugares donde se crean borradores.
- [ ] **Paso 4:** Correrlos. Tienen que PASAR. Correr también `npm test`.
- [ ] **Paso 5:** Commit: `feat(arca): borradores sin número en puntos de venta electrónicos`.

### Task 7: Autorizar al confirmar

**Archivos:**
- Crear: `src/modules/commercial/features/sales/features/invoices/shared/arca-authorization.server.ts` (+ `.test.ts`)
- Modificar: `confirmInvoice` y `cancelInvoice` (`invoices/list/actions.server.ts:673, 1088`)
- Modificar: `src/modules/commercial/shared/exchange-difference-document.ts`

**Interfaces:**
- Consume:
  - De la Task 3: `buildWsfeVoucher`, `assertIssueDateInWindow` y `resolveConcept`.
  - De la Task 4: `createArcaClient`, `getLastAuthorized`, `authorizeVoucher`, `getVoucherInfo` y `logArcaRequest`.
- Produce:
```ts
class ArcaRejectedError extends Error { observations: string[]; errors: string[] }
reserveArcaNumber(tx: Prisma.TransactionClient, inv: { id; companyId; pointOfSaleId; pointOfSaleNumber; voucherType }): Promise<{ afip: Afip; number: number; recovered?: { cae: string; caeExpiry: Date } }>
authorizeReservedInvoice(tx, invoiceId: string, reserved: Awaited<ReturnType<typeof reserveArcaNumber>>): Promise<{ cae: string; caeExpiry: Date }>
```

**Qué hace `reserveArcaNumber`:**
1. Toma `pg_advisory_xact_lock(hashtext(companyId || ':' || pointOfSaleId || ':' || voucherType))` con `tx.$executeRaw` (con parámetros).
2. Pide `last = getLastAuthorized(...)`.
3. Si `arca_requests` tiene un pedido aprobado para este `invoiceId` con `cae`, y `getVoucherInfo(last)` coincide en CAE, la operación es una recuperación y devuelve `{ number: last, recovered }`.
4. Si no, `number = last + 1`. Si ya hay un comprobante local con ese `(pointOfSaleId, voucherType, number)`, tira el error `'ARCA asigna el número N, que ya existe en este punto de venta. Usá un punto de venta dado de alta solo para factura electrónica.'`.
5. Guarda `number` y `fullNumber` en la factura.

**Qué hace `authorizeReservedInvoice`:**
- Si hay `recovered`, lo guarda.
- Si no, lee la factura con líneas, producto, cliente, percepciones y original, arma el pedido con `buildWsfeVoucher` y llama a `authorizeVoucher`. Siempre llama a `logArcaRequest`.
- Si se rechaza, tira `ArcaRejectedError`. Si se aprueba, guarda `cae` y `caeExpiryDate`.

- [ ] **Paso 1:** Escribir los tests, con tx y servicio de ARCA falsos (`vi.mock('@/shared/lib/arca')`):
  - `'reserva last+1 y guarda fullNumber'` (last = 7 → 8, `'0002-00000008'`).
  - `'toma el advisory lock antes de consultar a ARCA'`: se espera que `$executeRaw` se llame antes que `getLastAuthorized`.
  - `'número ya usado localmente → error claro'`.
  - `'recupera un CAE aprobado sin pedir otro'`: `authorizeVoucher` no se llama.
  - `'rechazo → ArcaRejectedError con observaciones y log en arca_requests'`.
  - `'aprobado → guarda cae y caeExpiryDate'`.
  - `cancelInvoice` con `cae` → `'Un comprobante autorizado por ARCA no se anula: emití una nota de crédito'`.
- [ ] **Paso 2:** Correrlos. Tienen que FALLAR.
- [ ] **Paso 3:** Implementar e integrar en `confirmInvoice`:
  - Antes de la transacción: si `pointOfSale.afipEnabled`, correr `assertIssueDateInWindow`.
  - Dentro de la transacción, justo después del `updateMany` que pasa a CONFIRMED: `reserveArcaNumber`.
  - Las notas de stock y el asiento tienen que usar el `fullNumber` reservado. Leer `updatedInvoice` después de reservar.
  - Como último paso antes del `return`: `authorizeReservedInvoice`.
  - Pasarle `{ timeout: 60_000, maxWait: 10_000 }` a `$transaction`.
  - Hacer lo mismo en `exchange-difference-document.ts` cuando el punto de venta de la factura original es electrónico.
- [ ] **Paso 4:** Correrlos. Tienen que PASAR. Correr también `npm test`.
- [ ] **Paso 5:** Commit: `feat(arca): autorizar comprobantes al confirmar`.

### Task 8: UI de facturas

**Archivos:**
- Modificar: `invoices/list/components/_InvoicesTable.tsx`, `invoices/list/columns.tsx`, `invoices/detail/InvoiceDetail.tsx`, `getInvoicesPaginated` / `getInvoiceById` (sumar `pointOfSale.afipEnabled` y `cae` al select)

- [ ] **Paso 1:** Cambios en el diálogo de confirmación:
  - Si el punto de venta es electrónico, agregar el texto: "Se va a autorizar en ARCA y recibirá número oficial y CAE. Después no se puede anular: se corrige con nota de crédito."
  - Si confirmar falla con `ArcaRejectedError`, mostrar sus observaciones en un `AlertDialog` y no en un toast que desaparece. La action devuelve `{ success: false, arca: { observations, errors } }` en vez de tirar el error, para que los mensajes lleguen al cliente en producción.
- [ ] **Paso 2:** En la lista, agregar la columna "ARCA" (`meta.title`) con estos badges:
  - "Autorizada" cuando tiene CAE.
  - "Borrador" en un punto de venta electrónico.
  - "—" en uno manual.
- [ ] **Paso 3:** En el detalle, sumar el badge "Autorizada por ARCA" junto al CAE y ocultar "Anular" cuando hay CAE.
- [ ] **Paso 4:** Probar en el navegador con un punto de venta electrónico (sin certificado se ve el error de "ARCA no configurado") y con uno manual (el flujo de hoy, sin cambios).
- [ ] **Paso 5:** Commit: `feat(arca): estado ARCA en facturas de venta`.

### Task 9: QR en el PDF (RG 4892)

**Archivos:**
- Crear: `src/shared/lib/arca/qr.ts` (+ `.test.ts`)
- Modificar: `src/modules/commercial/features/sales/shared/pdf/{data-mapper.ts, InvoiceTemplate.tsx, types.ts}`

**Interfaces que produce:** `buildArcaQrUrl(d: { issueDate: Date; cuit: string; pointOfSale: number; cbteTipo: number; number: number; total: number; docTipo: number; docNro: number; cae: string }): string`

- [ ] **Paso 1:** Escribir el test. Al decodificar el parámetro `p` de la URL tiene que dar exactamente:
  `{"ver":1,"fecha":"2026-12-22","cuit":30500123457,"ptoVta":2,"tipoCmp":1,"nroCmp":8,"importe":1210,"moneda":"PES","ctz":1,"tipoDocRec":80,"nroDocRec":20111111112,"tipoCodAut":"E","codAut":74123456789012}`
  La URL empieza con `https://www.afip.gob.ar/fe/qr/?p=`.
- [ ] **Paso 2:** Correrlo. Tiene que FALLAR.
- [ ] **Paso 3:** Implementar.
- [ ] **Paso 4:** Correrlo. Tiene que PASAR.
- [ ] **Paso 5:** En `data-mapper.ts`, cuando hay CAE, generar `qrDataUrl` con `QRCode.toDataURL(url, { margin: 0, width: 220 })`. En `InvoiceTemplate.tsx`, mostrarlo como `<Image>` de 80pt a la izquierda del bloque CAE, con el texto "Comprobante autorizado por ARCA".
- [ ] **Paso 6:** Bajar el PDF de una factura con CAE (en la base local, setear `cae` a mano) y escanear el QR. Tiene que abrir la URL de ARCA.
- [ ] **Paso 7:** Commit: `feat(arca): código QR en el PDF de facturas`.

### Task 10: Consulta de padrón al cargar clientes

**Archivos:**
- Crear: `src/modules/commercial/features/clients/shared/padron.server.ts` (action) y `components/_CuitPadronLookup.tsx`
- Modificar: `src/modules/commercial/features/clients/list/components/_ClientFormModal.tsx`

**Interfaces:**
- Consume: `lookupTaxpayer` de la Task 4.
- Produce: `lookupClientCuit(cuit: string): Promise<{ found: boolean; data?: { legalName; taxCondition: CustomerTaxCondition; address?; city?; province?; zipCode? }; errorMessage?: string }>`, con `checkPermission('commercial.clients','create')`.

- [ ] **Paso 1:** Test de la función pura `inferTaxConditionFromPadron`, que se mueve a un archivo puro en `src/shared/lib/arca/`:
  - Con `datosMonotributo` → MONOTRIBUTISTA.
  - Con impuesto 30 → RESPONSABLE_INSCRIPTO.
  - Con impuesto 32 → EXENTO.
  - Sin ninguno → CONSUMIDOR_FINAL.
- [ ] **Paso 2:** Correrlo (FALLA), implementar y correrlo de nuevo (PASA).
- [ ] **Paso 3:** Agregar el botón "Consultar en ARCA" junto al CUIT. Completa razón social, condición fiscal y domicilio sin pisar lo que el usuario ya escribió. Se oculta si no hay credencial activa.
- [ ] **Paso 4:** Commit: `feat(arca): consulta de CUIT en el padrón al cargar clientes`.

### Task 11: Documentación, guía y prueba en homologación

**Archivos:**
- Modificar: `docs/modules/commercial.md` (sección ARCA: flujo, numeración, recuperación, variables de entorno)
- Modificar: `docs/architecture/data-model.md`
- Modificar: `src/modules/help/features/guide/components/_CommercialGuide.tsx` (cómo dar de alta el certificado, qué cambia al confirmar, por qué no se anula)

- [ ] **Paso 1:** Escribir la documentación y la guía.
- [ ] **Paso 2:** Correr `npm run lint` sobre los archivos tocados, `npm run check-types` (contra la línea base), `npm test` y `npm run build`. Todo tiene que pasar.
- [ ] **Paso 3 (necesita al usuario):** Prueba de punta a punta en homologación.
  - El usuario genera el CSR en la app y lo sube en ARCA (homologación, con su CUIT y el servicio wsfe).
  - Vuelve a cargar el `.crt` y "Probar conexión" tiene que dar OK.
  - Confirmar, sobre un punto de venta electrónico:
    - Factura A a un responsable inscripto.
    - Factura B a un consumidor final sin documento.
    - NC A asociada a la primera.
    - Factura C, si la empresa es monotributista.
  - Todos tienen que quedar con CAE, números correlativos y un QR que abre en ARCA.
  - Forzar un rechazo, por ejemplo con fecha de hace 8 días editada en la base. El borrador tiene que seguir en borrador y mostrar el motivo.
- [ ] **Paso 4:** Commit: `docs(arca): documentación y guía de factura electrónica`.
