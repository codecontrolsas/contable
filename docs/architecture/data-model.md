# Modelo de Datos

Referencia: `prisma/schema.prisma`

Regenerar tipos: `npm run db:generate`

---

## Modelos por Dominio

### Geografia

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Country` | Paises | name, code (ISO 3166-1) |
| `Province` | Provincias | name |
| `City` | Ciudades | name, provinceId |

Relacion: Country ← Province ← City (jerarquica)

---

### Core (Empresas y Acceso)

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Company` | Empresa (tenant) | name, slug, taxId, taxStatus, isSingleCompany |
| `CompanyMember` | Miembro de empresa | companyId, userId, isActive, isOwner, roleId |
| `CompanyInvitation` | Invitacion pendiente | email, companyId, roleId, token, expiresAt |
| `UserPreference` | Preferencias de usuario | userId, activeCompanyId |

**Relaciones clave:**
- Company 1←N CompanyMember (usuarios en la empresa)
- CompanyMember N→1 CompanyRole (cada miembro tiene un rol)
- UserPreference almacena la empresa activa del usuario

---

### RBAC (Permisos)

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Route` | Rutas del sistema | path, module |
| `Action` | Acciones (view/create/update/delete) | slug |
| `CompanyRole` | Rol personalizado | name, slug, companyId, isSystem |
| `CompanyRolePermission` | Permiso de un rol | roleId, module, action |
| `CompanyMemberPermission` | Override individual | memberId, module, action, isGranted |
| `PermissionAuditLog` | Log de auditoria | action, details, performedBy |

**Jerarquia de permisos:**
```
CompanyRole
  └── CompanyRolePermission (permisos base del rol)

CompanyMember
  └── CompanyMemberPermission (overrides: isGranted true/false)
```

Resolucion: Owner/Developer → acceso total. Otros → rol base + overrides individuales.

---

### Empleados

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Employee` | Empleado | firstName, lastName, dni, status, hireDate, contractType, jobPosition, union, etc. |

**Enums de Employee:**
- `EmployeeStatus`: ACTIVE, INACTIVE, TERMINATED, ON_LEAVE, SUSPENDED
- `Gender`: MALE, FEMALE, OTHER
- `MaritalStatus`: SINGLE, MARRIED, DIVORCED, WIDOWED
- `TerminationReason`: RESIGNATION, DISMISSAL, RETIREMENT, etc.

---

### Equipamiento

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Vehicle` | Vehiculo/equipo y bien de uso (Contabilidad) | description, internNumber, serie, acquisitionDate, price, currency, costCenterId, domain, brand, model, year?, engine?, typeId?, typeOfVehicleId? |

**Enums:**
- `VehicleStatus`: ACTIVE, INACTIVE, MAINTENANCE, RETIRED
- `VehicleCondition`: EXCELLENT, GOOD, FAIR, POOR
- `VehicleTitularityType`: OWN, LEASED, THIRD_PARTY

### Depreciacion de Equipos

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `VehicleDepreciation` | Config depreciacion | vehicleId, method, grossValue, salvageValue, usefulLifeMonths, status |
| `DepreciationScheduleEntry` | Periodo del schedule | depreciationId, periodNumber, scheduledDate, amount, accumulatedAmount, bookValueAfter, journalEntryId? |
| `AssetValueAdjustment` | Ajuste de valor | vehicleId, date, previousValue, newValue, reason, journalEntryId? |

**Enums:**
- `DepreciationMethod`: STRAIGHT_LINE, DECLINING_BALANCE
- `DepreciationStatus`: ACTIVE, COMPLETED, SUSPENDED

**Relaciones clave:**
- Vehicle 1→1 VehicleDepreciation (config de depreciacion)
- VehicleDepreciation 1←N DepreciationScheduleEntry (periodos del schedule)
- Vehicle 1←N AssetValueAdjustment (historial de ajustes)
- DepreciationScheduleEntry N→1 JournalEntry (asiento contable al contabilizar)
- AssetValueAdjustment N→1 JournalEntry (asiento del ajuste, opcional)

---

### Documentos

| Modelo | Descripcion |
|--------|-------------|
| `DocumentType` | Tipo de documento (aplica a employee/equipment/company) |
| `EmployeeDocument` | Documento de empleado |
| `EmployeeDocumentHistory` | Historial de versiones |
| `EquipmentDocument` | Documento de equipo |
| `EquipmentDocumentHistory` | Historial de versiones |
| `CompanyDocument` | Documento de empresa |

**Filtros de DocumentType** (modelos pivote):
- `DocumentTypeJobPosition`, `DocumentTypeContractType`, `DocumentTypeJobCategory`
- `DocumentTypeUnion`, `DocumentTypeCollectiveAgreement`
- `DocumentTypeVehicleBrand`, `DocumentTypeVehicleType`

**Enums:**
- `DocumentAppliesTo`: EMPLOYEE, EQUIPMENT, COMPANY
- `DocumentState`: PENDING, APPROVED, REJECTED, EXPIRED

---

### Catalogos RRHH

| Modelo | Descripcion |
|--------|-------------|
| `ContractType` | Tipos de contrato |
| `JobPosition` | Puestos de trabajo |
| `Union` | Sindicatos |
| `CollectiveAgreement` | Convenios colectivos |
| `JobCategory` | Categorias laborales (→ CollectiveAgreement) |
| `CostCenter` | Centros de costo |
| `Sector` | Sectores |
| `TypeOperative` | Tipos operativos |

### Catalogos de Equipos

| Modelo | Descripcion |
|--------|-------------|
| `VehicleBrand` | Marcas (→ VehicleModel) |
| `VehicleModel` | Modelos de vehiculo |
| `VehicleType` | Tipos de vehiculo |
| `TypeOfVehicle` | Clasificaciones de vehiculo |
| `EquipmentOwner` | Titulares de equipo |
| `Contractor` | Contratistas |

---

### CRM (Comercial)

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Lead` | Lead de ventas | name, email, website, status, source |
| `Contact` | Contacto | name, email, phone |
| `Quote` | Cotizacion | number, status, total, version (sube con cada enmienda), closedManually (finalizado a mano) |
| `QuoteLine` | Línea de cotización | billingMode (`FIXED` cantidad vendida / `CONSUMPTION` a consumo, quantity 0), quantity, unitPrice, invoicedQty |
| `QuoteVersion` | Versión anterior de una cotización | quoteId, version (la reemplazada), lines (JSON snapshot), totales, reason, createdBy |
| `QuoteAttachment` | PDF adjunto de un presupuesto | quoteId, fileName, fileKey, uploadedBy |
| `ContractorAttachment` | Documento de un cliente | contractorId, companyId, fileName, fileKey, uploadedBy |
| `CrmActivity` (`crm_activities`) | Entrada de la línea de tiempo de un lead o cliente | type (`CrmActivityType`), systemEvent (`CrmSystemEvent`, solo si type = SYSTEM), occurredAt, summary, agreements, leadId / contractorId / contactId / quoteId / emailId (opcionales) |
| `CrmCommitment` (`crm_commitments`) | Compromiso con fecha | description, party (`US` nosotros / `THEM` ellos), dueDate (`@db.Date`), status (`PENDING`/`DONE`/`CANCELLED`), completedAt, activityId, emailId |
| `CrmEmail` (`crm_emails`) | Correo redactado para enviar desde el cliente de correo | toEmail, subject, body, status (`PENDING`/`SENT`/`REPLIED`/`DISCARDED`), sendOn (`@db.Date`), sentAt, repliedAt, replySummary |

Los tres modelos `Crm*` pertenecen a `Company` (`onDelete: Cascade`) y se vinculan de forma opcional a `Lead`, `Contractor`, `Contact` y `Quote` con `onDelete: SetNull` (inversas: `crmActivities`, `crmCommitments`, `crmEmails`). Entre ellos: `CrmActivity.emailId`, `CrmCommitment.activityId` y `CrmCommitment.emailId`, también `SetNull`. Índices: `[companyId, leadId, occurredAt]` y `[companyId, contractorId, occurredAt]` (actividades), `[companyId, status, dueDate]` (compromisos), `[companyId, status]` (correos). Migración: `20261224020219_crm_followup` (tablas, enums y copia del permiso `commercial.leads` → `commercial.followup`).

`CrmOpportunity` (`crm_opportunities`, Fase 2): negocio concreto con un lead o cliente (puede haber varios por empresa). Campos: name, stage (`CrmOpportunityStage`: `CONTACT`/`QUOTE_SENT`/`NEGOTIATION`/`WON`/`LOST`, default `CONTACT`), amount (`Decimal(12,2)?`), currency (default `ARS`), expectedCloseDate (`@db.Date`), lossReason (`CrmLossReason`: `PRICE`/`COMPETITOR`/`NO_BUDGET`/`NO_RESPONSE`/`OTHER`), lossNote, stageChangedAt, closedAt. Pertenece a `Company` (`Cascade`) y se vincula opcionalmente a `Lead` y `Contractor` (`SetNull`; inversas `crmOpportunities`). `CrmActivity`, `CrmCommitment`, `CrmEmail` y `Quote` suman `opportunityId` opcional (`SetNull`, con índice; relación `opportunity`, inversas `activities`/`commitments`/`emails`/`quotes`). Índices: `[companyId, stage]`, `[leadId]`, `[contractorId]`. `CrmSystemEvent` suma `OPPORTUNITY_CREATED`, `OPPORTUNITY_STAGE_CHANGED`, `OPPORTUNITY_WON` y `OPPORTUNITY_LOST`. Migración: `20261224122445_crm_opportunities` (tablas, enums, columnas y copia del permiso `commercial.leads` → `commercial.opportunities`).

Fase 3 (migración `20261224140000_crm_sequences_subscriptions`): `CrmSequence` (`crm_sequences`: baja lógica con `deletedAt` (migración `20261224150000_crm_sequence_soft_delete`); name, trigger `CrmSequenceTrigger` `MANUAL`/`QUOTE_SENT`/`LEAD_CREATED`/`RENEWAL`, autoStart, isActive; índice `[companyId, trigger]`; a lo sumo una con autoStart por disparador y empresa), `CrmSequenceStep` (`crm_sequence_steps`: order, action `CrmSequenceAction` `CALL`/`WHATSAPP`/`EMAIL`/`MEETING`/`REMINDER`, description, offsetDays; `@@unique([sequenceId, order])`, `Cascade`), `CrmSequenceRun` (`crm_sequence_runs`: status `CrmSequenceRunStatus` `ACTIVE`/`COMPLETED`/`STOPPED`, stopReason `CrmSequenceStopReason`, currentStep, startedAt, endedAt; `leadId`/`contractorId`/`opportunityId`/`quoteId`/`subscriptionId` opcionales con `SetNull`; índice `[companyId, status]`) y `CrmSubscription` (`crm_subscriptions`: abono de mantenimiento con name, amount `Decimal(12,2)`, currency, startDate/endDate `@db.Date`, status `CrmSubscriptionStatus` `ACTIVE`/`NOT_RENEWED`/`CANCELLED`, notes; `contractorId` obligatorio con `Cascade`; índices `[companyId, status, endDate]`, `[contractorId]`). `CrmCommitment` suma `sequenceRunId` (`SetNull`, índice) y `sequenceStep`; `CrmOpportunity` suma `subscriptionId` (`SetNull`), `renewalOfEndDate` (`@db.Date`) y `@@unique([subscriptionId, renewalOfEndDate])` para no duplicar la oportunidad de renovación. `CrmSystemEvent` suma `SEQUENCE_STARTED`, `SEQUENCE_COMPLETED`, `SEQUENCE_STOPPED`, `SUBSCRIPTION_RENEWED` y `SUBSCRIPTION_NOT_RENEWED`. La migración corre en una transacción, copia los permisos (`commercial.opportunities` → `commercial.crm-reports`, `commercial.clients` → `commercial.subscriptions`) y crea por empresa las tres secuencias de entrada (`DEFAULT_SEQUENCES` en `src/shared/lib/followup/sequence-defaults.ts`).

`LeadStatus` (`lead_status`) ya no tiene `NEGOTIATING`: quedan `NEW`, `CONTACTED`, `CONVERTED`, `REJECTED`, `INACTIVE`. La migración `20261224130000_lead_status_without_negotiating` crea, por cada lead activo que estaba en negociación, una `CrmOpportunity` en etapa `NEGOTIATION` (nombre `Negocio con <lead>`, `stageChangedAt` = última actividad o `updatedAt` del lead), le vincula sus actividades, compromisos, correos y presupuestos (DRAFT/SENT/ACCEPTED/COMPLETED), pasa todos los leads en negociación (activos e inactivos) a `CONTACTED` y recrea el enum.

`Lead` guarda el descarte (`REJECTED`, «Descartado») en `discardReason` (`CrmLossReason`), `discardNote`, `discardedAt` y `discardedFrom` (estado previo, para recuperarlo). Migración: `20261225120000_lead_discard_reason`.

`SalesInvoiceLine.quoteLineId` (opcional, `onDelete: SetNull`) vincula la línea de factura con la línea de cotización que factura.

---

### Productos

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `ProductCategory` | Categoria (arbol) | name, parentId (self-referential) |
| `Product` | Producto/servicio | name, code, barcode, type, salePrice, purchasePrice, trackStock |
| `Supplier` | Proveedor | businessName, taxId, taxCondition, status |
| `PriceList` | Lista de precios | name, isDefault |
| `PriceListItem` | Item de lista | priceListId, productId, price |

**Enums:**
- `ProductType`: PRODUCT, SERVICE
- `ProductStatus`: ACTIVE, INACTIVE
- `SupplierTaxCondition`: MONOTRIBUTISTA, RESPONSABLE_INSCRIPTO, EXENTO, CONSUMIDOR_FINAL, NO_RESPONSABLE
- `SupplierStatus`: ACTIVE, INACTIVE

---

### Almacenes y Stock

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Warehouse` | Almacen | name, type, address |
| `WarehouseStock` | Stock por producto/almacen | warehouseId, productId, quantity |
| `StockMovement` | Movimiento de stock | type, quantity, productId, warehouseId |

**Enums:**
- `StockMovementType`: IN, OUT, ADJUSTMENT, TRANSFER_IN, TRANSFER_OUT, SALE, PURCHASE, RETURN

---

### Ventas

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `SalesPointOfSale` | Punto de venta | name, number, afipEnabled (electrónico: requiere credencial ARCA activa) |
| `SalesInvoice` | Factura de venta | voucherType, number (null = borrador en PV electrónico; lo asigna ARCA al confirmar), fullNumber ('NNNN-BORRADOR' mientras tanto), cae, caeExpiryDate, arcaEnvironment (ambiente de ARCA que dio el CAE; null = cargado a mano), status, subtotal, taxAmount, total, clientId, currency, exchangeRate, foreignTotal (moneda de referencia), generatedByReceiptId (ND/NC por diferencia de cambio) |
| `SalesInvoiceLine` | Linea de factura | productId, quantity, unitPrice, taxRate, total |
| `SalesCreditNoteApplication` | Aplicacion de NC a factura | creditNoteId, invoiceId, amount |
| `ArcaCredential` | Credencial ARCA por empresa y ambiente (`arca_credentials`) | cuit, certificate (null = CSR pendiente) y privateKey cifrados AES-256-GCM, environment (HOMOLOGACION/PRODUCCION), isActive (una activa por empresa, índice único parcial), certificateExpiresAt, alias, token/sign/tokenExpiry (TA de wsfe), padronToken/padronSign/padronTokenExpiry (TA del padrón) |
| `ArcaRequest` | Registro de cada pedido a ARCA (`arca_requests`) | companyId, invoiceId?, service, method (FECAESolicitar…), request, response, cae, result (A/R), observations. Se escribe fuera de la transacción de confirmación; `response.noResponse` marca los pedidos sin respuesta (recuperables); una fila posterior con `response.resolved = 'not-authorized'` los cierra cuando ARCA confirma que no se autorizaron. El `request` de FECAESolicitar lleva `_emisor` (CUIT y ambiente) y, en las ND/NC por diferencia de cambio, `_context` (recibo + factura original + tipo) |

**Enums:**
- `VoucherType`: FACTURA_A, FACTURA_B, FACTURA_C, NOTA_CREDITO_A/B/C, NOTA_DEBITO_A/B/C, RECIBO_X
- `SalesInvoiceStatus`: DRAFT, CONFIRMED, CANCELLED

**Flujo:** DRAFT → CONFIRMED (genera asiento contable, actualiza stock) → CANCELLED (reversa)

---

### Compras

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `PurchaseInvoice` | Factura de compra | voucherType, number, status, supplierId |
| `PurchaseInvoiceLine` | Linea de compra | productId, quantity, unitPrice |
| `PurchaseCreditNoteApplication` | Aplicacion de NC | creditNoteId, invoiceId, amount |

**Restricciones:** `PurchaseInvoice` tiene `@@unique([companyId, supplierId, voucherType, fullNumber])`. Antes no incluía `voucherType`; ahora una nota de crédito puede repetir el número de una factura del mismo proveedor. Migración `20261221140000_purchase_invoice_unique_voucher_type` (reemplaza el índice; solo relaja la restricción, no puede fallar por datos existentes).

**Enums:**
- `PurchaseInvoiceStatus`: DRAFT, CONFIRMED, CANCELLED

---

### Ordenes de Compra

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `PurchaseOrder` | Orden de compra | number (OC-XXXXX), status, supplierId, issueDate, expectedDeliveryDate, subtotal, taxAmount, total, approvedById, rejectionReason |
| `PurchaseOrderLine` | Linea de orden | purchaseOrderId, productId, quantity, receivedQuantity, unitPrice, taxRate, taxAmount, total |
| `PurchaseOrderInstallment` | Cuota/entrega de OC | orderId, number, dueDate, amount, status, purchaseInvoiceId |

**Relaciones:**
- PurchaseOrder N→1 Supplier (proveedor)
- PurchaseOrder N→1 Company (empresa/tenant)
- PurchaseOrder 1←N PurchaseOrderLine (lineas de detalle)
- PurchaseOrder 1←N PurchaseOrderInstallment (cuotas)
- PurchaseOrderLine N→1 Product (producto)
- PurchaseOrderInstallment N→1 PurchaseInvoice (factura vinculada, opcional)

**Enums:**
- `PurchaseOrderStatus`: DRAFT, PENDING_APPROVAL, APPROVED, PARTIALLY_RECEIVED, COMPLETED, CANCELLED
- `PurchaseOrderInstallmentStatus`: PENDING, INVOICED, PAID

**Flujo:** DRAFT → PENDING_APPROVAL → APPROVED → PARTIALLY_RECEIVED → COMPLETED. Cancelacion posible desde cualquier estado excepto COMPLETED.

---

### Remitos de Recepcion

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `ReceivingNote` | Remito de recepcion | fullNumber (RR-XXXXX), status, supplierId, warehouseId, purchaseOrderId?, purchaseInvoiceId? |
| `ReceivingNoteLine` | Linea de remito | productId, quantity, purchaseOrderLineId? |

**Relaciones:**
- ReceivingNote N→1 Supplier (proveedor)
- ReceivingNote N→1 Warehouse (almacen destino)
- ReceivingNote N→1 PurchaseOrder (OC vinculada, opcional)
- ReceivingNote N→1 PurchaseInvoice (FC vinculada, opcional)
- ReceivingNote 1←N ReceivingNoteLine (lineas de detalle)
- ReceivingNoteLine N→1 Product (producto)
- ReceivingNoteLine N→1 PurchaseOrderLine (linea de OC, opcional)

**Enums:**
- `ReceivingNoteStatus`: DRAFT, CONFIRMED, CANCELLED

**Flujo:** DRAFT → CONFIRMED (actualiza stock, receivedQty) → CANCELLED (reversa stock, re-evalua OC)

---

### Tesoreria

| Modelo | Descripcion |
|--------|-------------|
| `BankAccount` | Cuenta bancaria (type, status, balance) |
| `BankMovement` | Movimiento bancario (type: DEBIT/CREDIT, amount). Suma `statementId` (resumen de origen), `journalEntryId` (asiento propio, único), `pendingDocument` (`PAYMENT_ORDER`/`RECEIPT`: documento que falta), `counterpartyTaxId` e `internalTransfer` (pata de una transferencia entre cuentas propias: no genera OP/recibo ni se le asigna cuenta; migración `20261222200000` la marca en los existentes por la referencia `TRF-AAAAMMDD-…` o por el asiento "Transferencia bancaria - …"/"Transferencia banco→caja - …") |
| `BankStatement` | Resumen bancario cargado: empresa, cuenta, período, saldos inicial/final, `balanceConfirmed`, archivo (`fileKey`, `fileName`), usuario y fecha. 1←N `BankMovement` |
| `Receipt` | Recibo de cobro (clientId, status, total, `roundingAdjustment` Decimal(15,2) default 0: ajuste por redondeo de hasta $1) |
| `ReceiptItem` | Facturas aplicadas al recibo; en facturas USD guarda exchangeRate (TC de cobro), foreignAmount y exchangeDifference |
| `ReceiptPayment` | Medios de pago del recibo; `bankMovementId` (único) cuando el cobro toma un movimiento bancario existente |
| `ReceiptWithholding` | Retenciones del recibo |
| `PaymentOrder` | Orden de pago (supplierId, status, total, `roundingAdjustment` Decimal(15,2) default 0: ajuste por redondeo de hasta $1) |
| `PaymentOrderItem` | Facturas aplicadas a la OP |
| `PaymentOrderPayment` | Medios de pago de la OP; `bankMovementId` (único) cuando el pago toma un movimiento bancario existente |
| `PaymentOrderWithholding` | Retenciones de la OP |
| `CashRegister` | Caja registradora |
| `CashRegisterSession` | Sesion de caja (apertura/cierre) |
| `CashMovement` | Movimiento de caja |

**Enums:**
- `BankAccountType`: CHECKING, SAVINGS
- `BankMovementType`: DEBIT, CREDIT
- `BankMovementPendingDocument`: PAYMENT_ORDER, RECEIPT

- `PaymentMethod`: CASH, TRANSFER, CHECK, CREDIT_CARD, DEBIT_CARD, ECHEQ, OTHER
- `ReceiptStatus` / `PaymentOrderStatus`: DRAFT, CONFIRMED, CANCELLED
- `WithholdingTaxType`: IVA, GANANCIAS, IIBB, SUSS

La migración `20261222180000_bank_statements_and_movement_usage` vincula los movimientos viejos con sus asientos cuando hay un único candidato.

---

### Gastos

| Modelo | Descripcion |
|--------|-------------|
| `ExpenseCategory` | Categoria de gasto |
| `Expense` | Gasto (description, amount, date, status, supplierId?) |
| `ExpenseAttachment` | Adjunto de gasto |

**Enums:**
- `ExpenseStatus`: PENDING, PAID, CANCELLED

---

### Contabilidad

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Account` | Cuenta contable (arbol) | code, name, type, nature, parentId, level |
| `JournalEntry` | Asiento contable | number, date, description, status, isAutomatic, reversedById |
| `JournalEntryLine` | Linea de asiento | accountId, debit, credit, description |
| `AccountingSettings` | Config contable | salesAccountId, purchasesAccountId, vatAccountId, fixedAssetAccountId, depreciationExpenseAccountId, lockedUntilDate, roundingDifferencesAccountId (contrapartida del ajuste por redondeo), etc. |
| `CompanyDocumentAiSettings` | Lectura con IA por empresa (1:1 con Company; no es contable) | provider (`anthropic`, `minimax`, `xai`, `deepseek`), model, claves cifradas por proveedor (`anthropic_key`, `minimax_key`, `xai_key`, `deepseek_key` y sus `*_last4`; solo se exponen los ultimos 4), companyId unico |
| `RecurringEntry` | Asiento recurrente | frequency, nextExecution, templateLines |
| `RecurringEntryLine` | Linea de asiento recurrente | accountId, debitAmount, creditAmount |

**Enums:**
- `AccountType`: ASSET, LIABILITY, EQUITY, INCOME, EXPENSE
- `AccountNature`: DEBIT, CREDIT
- `JournalEntryStatus`: DRAFT, POSTED, REVERSED
- `RecurringFrequency`: DAILY, WEEKLY, MONTHLY, QUARTERLY, YEARLY

**Relaciones clave:**
- Account es self-referential (parentId → arbol jerarquico)
- JournalEntry puede ser automatico (generado por comercial) o manual
- JournalEntry puede ser reversado (reversedById → otro entry)
- AccountingSettings mapea cuentas contables a funciones (ventas, compras, IVA, bancos, etc.)
- Saldos de Apertura: implementado como JournalEntry (description='Asiento de Apertura', status=POSTED) sin modelo nuevo. Facturas de apertura se identifican por internalNotes='opening-balance' y journalEntryId=null.

### Presupuestos

| Modelo | Descripcion | Campos clave |
|--------|-------------|--------------|
| `Budget` | Presupuesto por cuenta y ano fiscal | companyId, accountId, fiscalYear, status, monthlyAmounts (Json, number[12]), totalAmount (Decimal 12,2), notes, createdBy |
| `BudgetRevision` | Revision formal de presupuesto | budgetId, previousAmounts (Json), newAmounts (Json), previousTotal (Decimal 12,2), newTotal (Decimal 12,2), reason, createdBy |

**Enums:**
- `BudgetStatus`: DRAFT, ACTIVE, CLOSED

**Relaciones clave:**
- Budget N→1 Company (empresa/tenant, onDelete Cascade)
- Budget N→1 Account (cuenta contable)
- Budget 1←N BudgetRevision (historial de revisiones, onDelete Cascade)

**Constraints:**
- `Budget @@unique([companyId, accountId, fiscalYear])`: un solo presupuesto por cuenta y ano fiscal
- `monthlyAmounts` almacena un array Json de 12 numeros alineados al inicio del ejercicio fiscal (indice 0 = primer mes fiscal)
- Solo cuentas hoja (sin hijos) de tipo EXPENSE o REVENUE pueden tener presupuesto

---
