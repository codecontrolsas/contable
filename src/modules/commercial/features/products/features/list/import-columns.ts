/** Columnas de la plantilla de Excel para importar productos */
export const PRODUCT_IMPORT_COLUMNS = [
  { key: 'code', label: 'Código', required: true, example: 'FIL-001', width: 15 },
  { key: 'name', label: 'Nombre', required: true, example: 'Filtro de aceite W719/5', width: 35 },
  { key: 'description', label: 'Descripción', required: false, example: 'Filtro de aceite para motor 1.6 16v', width: 40 },
  { key: 'categoryName', label: 'Categoría', required: false, example: 'Filtros', width: 20 },
  { key: 'costPrice', label: 'Precio Costo', required: false, example: '1500', width: 15 },
  { key: 'salePrice', label: 'Precio Venta (sin IVA)', required: false, example: '2500', width: 20 },
  { key: 'vatRate', label: 'IVA %', required: false, example: '21', width: 10 },
  { key: 'unitOfMeasure', label: 'Unidad Medida', required: false, example: 'UN', width: 15 },
  { key: 'barcode', label: 'Código de Barras', required: false, example: '7790001234567', width: 20 },
  { key: 'brand', label: 'Marca', required: false, example: 'Mann Filter', width: 20 },
  { key: 'model', label: 'Modelo', required: false, example: 'W719/5', width: 15 },
  { key: 'oemCode', label: 'Código OEM', required: false, example: 'OE-12345', width: 20 },
  { key: 'auxiliaryCode', label: 'Código Auxiliar', required: false, example: 'AUX-67890', width: 20 },
] as const;
