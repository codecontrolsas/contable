# Grok y DeepSeek como proveedores de la lectura con IA — diseño corto

Fecha: 2026-12-23. Aprobado por el usuario en la conversación ("sí, avanzá con grok y deepseek así").

## Qué y por qué
La lectura de comprobantes con IA (facturas de compra, de venta y resúmenes bancarios) hoy admite Claude y MiniMax.
El usuario quiere poder elegir también **Grok (xAI)** y **DeepSeek**, por empresa, desde la misma pantalla
*Empresa → Lectura con IA*.

## Decisiones
- **DeepSeek**: por su API compatible con la de Anthropic (`https://api.deepseek.com/anthropic`), igual que MiniMax:
  SDK de Anthropic, herramienta + `tool_choice: auto`, PDF como texto extraído, fotos en base64.
  Modelos: `deepseek-flash` (recomendado, lee fotos) y `deepseek-v4-pro` (no lee fotos: la API las reemplaza por
  "[Unsupported Image]"; se corta antes con un error propio).
- **Grok**: xAI dio de baja su API compatible con Anthropic. Se usa su Responses API (formato OpenAI) en
  `https://api.grok.com/v1` con la librería oficial `openai` (dependencia nueva, aprobada).
  Salida estructurada con `text.format` `json_schema` estricto. `store: false` (xAI guarda por defecto).
  Grok no acepta un PDF dentro del pedido (solo URL pública o archivo subido a xAI): se le manda **el texto del PDF**,
  como a MiniMax, para no dejar facturas guardadas en xAI. Fotos en base64 (data URL).
  Modelos: `grok-4.7` (recomendado) y `grok-4.3` (más económico).
- PDF escaneado sin texto: igual que con MiniMax (SCANNED_PDF, se ofrece Claude solo con autorización).
- Nunca se cambia de proveedor ni modelo solo; las alternativas siguen siendo solo Claude y con autorización.
- Claves: columnas nuevas cifradas como las actuales (`xai_key`, `deepseek_key` + `_last4`), valores de enum
  `xai` y `deepseek`. Internamente el código pasa a mapas por proveedor para no repetir lógica por clave.
- Mensaje de cuenta sin crédito (ACCOUNT_LIMIT): Claude; DeepSeek también cae ahí por su 402 "Insufficient Balance"
  (usa el SDK de Anthropic). Grok: 400 → FILE_NOT_ACCEPTED, el resto PROVIDER_ERROR.

## Fuera de alcance
Subir archivos al almacenamiento de xAI; convertir PDFs a imagen; probar contra las APIs reales (se prueba con
respuestas simuladas).
