'use client';

import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/shared/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { Textarea } from '@/shared/components/ui/textarea';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import {
  createPurchaseInvoice,
  updatePurchaseInvoice,
  getSupplierInvoicesForSelect,
  getApprovedPurchaseOrdersForInvoicing,
  getPurchaseOrderLinesForInvoicing,
} from '../../list/actions.server';
import { isCreditNote, isDebitNote } from '@/modules/commercial/shared/voucher-utils';
import { addProductToSupplier } from '@/modules/commercial/features/suppliers/features/detail/actions.server';
import {
  LINE_TYPE_LABELS,
  purchaseInvoiceFormSchema,
  VOUCHER_TYPE_LABELS,
  type PurchaseInvoiceFormInput,
} from '../../shared/validators';
import { stalePrintedFields } from '../../shared/form-amounts';
import { _OptionSelect } from './_OptionSelect';
import { _PerceptionsFields } from './_PerceptionsFields';
import { _PurchaseLineTotals, _PurchaseTotals } from './_PurchaseTotals';
import moment from 'moment';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/shared/components/ui/card';
import type { SupplierSelectItem, ProductSelectItem } from '../../list/actions.server';
import { DateInput } from '@/shared/components/common/_DateInput';

const LINE_TYPES = Object.entries(LINE_TYPE_LABELS);

interface PurchaseInvoiceFormProps {
  suppliers: SupplierSelectItem[];
  products: ProductSelectItem[];
  mode?: 'create' | 'edit';
  invoiceId?: string;
  defaultValues?: Partial<PurchaseInvoiceFormInput>;
}

export function _PurchaseInvoiceForm({
  suppliers,
  products,
  mode = 'create',
  invoiceId,
  defaultValues: initialValues,
}: PurchaseInvoiceFormProps) {
  const router = useRouter();
  const [originalInvoices, setOriginalInvoices] = useState<Awaited<ReturnType<typeof getSupplierInvoicesForSelect>>>([]);
  const [loadingOriginalInvoices, setLoadingOriginalInvoices] = useState(false);

  const form = useForm<PurchaseInvoiceFormInput>({
    resolver: zodResolver(purchaseInvoiceFormSchema),
    defaultValues: initialValues || {
      supplierId: '',
      voucherType: 'FACTURA_A',
      originalInvoiceId: '',
      purchaseOrderId: '',
      pointOfSale: '',
      number: '',
      issueDate: new Date(),
      dueDate: undefined,
      cae: '',
      notes: '',
      lines: [],
      perceptions: [],
    },
  });

  const { fields, append, remove, replace } = useFieldArray({
    control: form.control,
    name: 'lines',
  });

  // Los importes impresos dejan de valer cuando el usuario corrige lo que los origina
  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      if (!name) return;
      stalePrintedFields(name, mode).forEach((field) => {
        if (form.getValues(field) !== undefined) form.setValue(field, undefined);
      });
    });

    return () => subscription.unsubscribe();
  }, [form, mode]);

  // Cargar facturas originales cuando se selecciona NC/ND
  const watchedVoucherType = form.watch('voucherType');
  const watchedSupplierId = form.watch('supplierId');
  const showOriginalInvoice = watchedVoucherType && (isCreditNote(watchedVoucherType) || isDebitNote(watchedVoucherType));

  // Ordenar productos: primero los del proveedor seleccionado
  const sortedProducts = useMemo(() => {
    if (!watchedSupplierId) return products;
    const supplierProducts = products.filter((p) => p.supplierIds?.includes(watchedSupplierId));
    const otherProducts = products.filter((p) => !p.supplierIds?.includes(watchedSupplierId));
    return [...supplierProducts, ...otherProducts];
  }, [products, watchedSupplierId]);

  // Facturas tipo C no llevan IVA — forzar 0% en todas las líneas
  const isTypeC = watchedVoucherType?.endsWith('_C') || false;

  useEffect(() => {
    if (!isTypeC) return;
    const lines = form.getValues('lines');
    lines.forEach((line, idx) => {
      if (line.vatRate !== '0') {
        form.setValue(`lines.${idx}.vatRate`, '0');
      }
    });
  }, [isTypeC]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!showOriginalInvoice || !watchedSupplierId) {
      setOriginalInvoices([]);
      form.setValue('originalInvoiceId', '');
      return;
    }

    const fetchInvoices = async () => {
      setLoadingOriginalInvoices(true);
      try {
        const invoices = await getSupplierInvoicesForSelect(watchedSupplierId);
        setOriginalInvoices(invoices);
      } catch {
        setOriginalInvoices([]);
      } finally {
        setLoadingOriginalInvoices(false);
      }
    };

    fetchInvoices();
  }, [showOriginalInvoice, watchedSupplierId]);

  // ============================================
  // VINCULACIÓN CON ORDEN DE COMPRA
  // ============================================

  const isRegularInvoice = watchedVoucherType && !isCreditNote(watchedVoucherType) && !isDebitNote(watchedVoucherType);
  const watchedPurchaseOrderId = form.watch('purchaseOrderId');

  // OCs aprobadas del proveedor
  const { data: purchaseOrders = [], isFetching: loadingPOs } = useQuery({
    queryKey: ['approvedPOsForInvoicing', watchedSupplierId],
    queryFn: () => getApprovedPurchaseOrdersForInvoicing(watchedSupplierId),
    enabled: Boolean(watchedSupplierId) && !!isRegularInvoice,
  });

  // Líneas de la OC seleccionada
  const { data: poLines = [], isFetching: loadingPOLines } = useQuery({
    queryKey: ['poLinesForInvoicing', watchedPurchaseOrderId],
    queryFn: () => getPurchaseOrderLinesForInvoicing(watchedPurchaseOrderId!),
    enabled: Boolean(watchedPurchaseOrderId) && watchedPurchaseOrderId !== '',
  });

  // Auto-poblar líneas cuando se selecciona una OC
  useEffect(() => {
    if (!watchedPurchaseOrderId || watchedPurchaseOrderId === '' || loadingPOLines) return;

    if (poLines.length > 0) {
      replace(
        poLines.map((line) => ({
          productId: line.productId ?? undefined,
          description: line.description,
          quantity: String(line.pendingQty),
          unitCost: String(line.unitCost),
          vatRate: String(line.vatRate),
          lineType: 'TAXED' as const,
          purchaseOrderLineId: line.id,
        }))
      );
    }
  }, [poLines, loadingPOLines, watchedPurchaseOrderId, replace]);

  // Limpiar OC al cambiar proveedor
  useEffect(() => {
    if (watchedPurchaseOrderId) {
      form.setValue('purchaseOrderId', '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedSupplierId]);

  // Limpiar OC al cambiar a NC/ND
  useEffect(() => {
    if (!isRegularInvoice && watchedPurchaseOrderId) {
      form.setValue('purchaseOrderId', '');
      replace([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRegularInvoice]);

  const onSubmit = async (data: PurchaseInvoiceFormInput) => {
    // Validar cantidades contra líneas de OC pendientes
    if (watchedPurchaseOrderId && watchedPurchaseOrderId !== '' && poLines.length > 0) {
      let hasError = false;
      data.lines.forEach((line, index) => {
        const poLine = poLines.find((pl) => pl.id === line.purchaseOrderLineId);
        if (poLine && parseFloat(line.quantity) > poLine.pendingQty) {
          form.setError(`lines.${index}.quantity`, {
            type: 'manual',
            message: `Máximo permitido: ${poLine.pendingQty}`,
          });
          hasError = true;
        }
      });
      if (hasError) return;
    }

    try {
      if (mode === 'edit' && invoiceId) {
        // Modo edición
        const result = await updatePurchaseInvoice(invoiceId, data);
        toast.success('Factura de compra actualizada correctamente');
        router.push(`/dashboard/commercial/purchases/${result.id}`);
      } else {
        // Modo creación
        const result = await createPurchaseInvoice(data);
        toast.success('Factura de compra creada correctamente');
        router.push(`/dashboard/commercial/purchases/${result.id}`);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : `Error al ${mode === 'edit' ? 'actualizar' : 'crear'} la factura`
      );
    }
  };

  const addLine = () => {
    append({
      productId: undefined,
      description: '',
      quantity: '1',
      unitCost: '0',
      vatRate: isTypeC ? '0' : '21',
      lineType: 'TAXED',
      purchaseOrderLineId: '',
    });
  };

  // Solo las líneas gravadas de comprobantes que no son tipo C llevan IVA
  const lineVatRate = (index: number, rate: string) =>
    isTypeC || form.getValues(`lines.${index}.lineType`) !== 'TAXED' ? '0' : rate;

  const fillProductData = async (index: number, productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    form.setValue(`lines.${index}.description`, product.name);
    form.setValue(`lines.${index}.unitCost`, product.costPrice.toString());
    form.setValue(`lines.${index}.vatRate`, lineVatRate(index, product.vatRate.toString()));

    // Sugerir asociar si el producto no está vinculado al proveedor
    if (watchedSupplierId && !product.supplierIds?.includes(watchedSupplierId)) {
      const supplierId = watchedSupplierId;
      toast(`"${product.name}" no está asociado a este proveedor`, {
        action: {
          label: 'Asociar',
          onClick: async () => {
            try {
              await addProductToSupplier(supplierId, { productId });
              toast.success('Producto asociado al proveedor');
            } catch {
              // No bloquea el flujo
            }
          },
        },
        duration: 8000,
      });
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-6">
        {/* Datos del Comprobante */}
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Datos del Comprobante</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Proveedor */}
            <FormField
              control={form.control}
              name="supplierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Proveedor *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona un proveedor" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {suppliers.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.tradeName || supplier.businessName} - {supplier.taxId}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Tipo de Comprobante */}
            <FormField
              control={form.control}
              name="voucherType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tipo de Comprobante *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona un tipo" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Object.entries(VOUCHER_TYPE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Factura Original (solo para NC/ND) */}
            {showOriginalInvoice && (
              <FormField
                control={form.control}
                name="originalInvoiceId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Factura Original (opcional)</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || ''}
                      disabled={loadingOriginalInvoices}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              loadingOriginalInvoices
                                ? 'Cargando facturas...'
                                : 'Seleccionar factura original'
                            }
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {originalInvoices.map((inv) => (
                          <SelectItem key={inv.id} value={inv.id}>
                            {inv.fullNumber} - ${inv.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })} - {moment(inv.issueDate).format('DD/MM/YYYY')}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-sm text-muted-foreground">
                      Vincula esta {isCreditNote(watchedVoucherType) ? 'nota de crédito' : 'nota de débito'} a una factura existente
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {/* Orden de Compra (solo facturas regulares, si hay OCs disponibles) */}
            {isRegularInvoice && watchedSupplierId && (
              <FormField
                control={form.control}
                name="purchaseOrderId"
                render={({ field }) => (
                  <FormItem className="md:col-span-2">
                    <FormLabel>Orden de Compra (opcional)</FormLabel>
                    <Select
                      onValueChange={(value) => {
                        const actualValue = value === '__none__' ? '' : value;
                        field.onChange(actualValue);
                        if (!actualValue) {
                          replace([]);
                        }
                      }}
                      value={field.value || '__none__'}
                      disabled={loadingPOs}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              loadingPOs
                                ? 'Cargando órdenes...'
                                : purchaseOrders.length === 0
                                  ? 'No hay OC pendientes de facturar'
                                  : 'Seleccionar orden de compra'
                            }
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="__none__">Sin orden de compra</SelectItem>
                        {purchaseOrders.map((po) => (
                          <SelectItem key={po.id} value={po.id}>
                            {po.fullNumber} - {moment.utc(po.issueDate).format('DD/MM/YYYY')} - ${po.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {loadingPOLines && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Cargando líneas de la OC...
                      </div>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {/* Punto de Venta */}
            <FormField
              control={form.control}
              name="pointOfSale"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Punto de Venta *</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="0001"
                      maxLength={5}
                      className="font-mono"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Número */}
            <FormField
              control={form.control}
              name="number"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Número *</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="00000123"
                      maxLength={8}
                      className="font-mono"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Fecha de Emisión */}
            <FormField
              control={form.control}
              name="issueDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha de Emisión *</FormLabel>
                  <FormControl>
                    <DateInput
                      ref={field.ref}
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Fecha de Vencimiento */}
            <FormField
              control={form.control}
              name="dueDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha de Vencimiento</FormLabel>
                  <FormControl>
                    <DateInput
                      ref={field.ref}
                      value={field.value}
                      onChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* CAE */}
            <FormField
              control={form.control}
              name="cae"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>CAE (Código de Autorización Electrónica)</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Opcional"
                      className="font-mono"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Observaciones */}
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel>Observaciones</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="Observaciones adicionales..."
                      rows={3}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </Card>

        {/* Líneas de la Factura */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">Líneas de la Factura</h3>
            <Button type="button" onClick={addLine} variant="outline" size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Agregar Línea
            </Button>
          </div>

          {fields.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No hay líneas agregadas. Haz clic en "Agregar Línea" para empezar.
            </div>
          )}

          <div className="space-y-4">
            {fields.map((field, index) => (
              <Card key={field.id} className="p-4">
                <div className="flex items-start justify-between mb-4">
                  <h4 className="font-medium">Línea {index + 1}</h4>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => remove(index)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Producto (opcional) */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.productId`}
                    render={({ field }) => (
                      <FormItem className="lg:col-span-2">
                        <FormLabel>Producto</FormLabel>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value);
                            fillProductData(index, value);
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Opcional" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent position="popper" className="max-h-[250px]">
                            {sortedProducts.map((product) => {
                              const isSupplierProduct = watchedSupplierId && product.supplierIds?.includes(watchedSupplierId);
                              return (
                                <SelectItem key={product.id} value={product.id}>
                                  {isSupplierProduct && '★ '}{product.code} - {product.name}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Descripción */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.description`}
                    render={({ field }) => (
                      <FormItem className="lg:col-span-2">
                        <FormLabel>Descripción *</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="Descripción del ítem" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Cantidad */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.quantity`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cantidad *</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="number"
                            step="0.001"
                            min="0"
                            placeholder="1"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Costo Unitario */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.unitCost`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Costo Unitario *</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Tipo de línea */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.lineType`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tipo *</FormLabel>
                        <_OptionSelect
                          value={field.value}
                          options={LINE_TYPES}
                          onChange={(value) => {
                            field.onChange(value);
                            const productId = form.getValues(`lines.${index}.productId`);
                            const product = products.find((p) => p.id === productId);
                            form.setValue(
                              `lines.${index}.vatRate`,
                              lineVatRate(index, product?.vatRate.toString() ?? '21')
                            );
                          }}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Alícuota IVA */}
                  <FormField
                    control={form.control}
                    name={`lines.${index}.vatRate`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>IVA % *</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                          disabled={isTypeC || form.watch(`lines.${index}.lineType`) !== 'TAXED'}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecciona" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="0">0%</SelectItem>
                            <SelectItem value="2.5">2.5%</SelectItem>
                            <SelectItem value="5">5%</SelectItem>
                            <SelectItem value="10.5">10.5%</SelectItem>
                            <SelectItem value="21">21%</SelectItem>
                            <SelectItem value="27">27%</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <_PurchaseLineTotals form={form} index={index} />
              </Card>
            ))}
          </div>
        </Card>

        <_PerceptionsFields form={form} />

        {fields.length > 0 && <_PurchaseTotals form={form} />}

        {/* Botones de Acción */}
        <div className="flex justify-end gap-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Guardando...' : 'Guardar Factura'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
