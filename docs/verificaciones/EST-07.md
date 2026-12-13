# EST-07 · Recuperación de eventos

Redacción: 2026-12-13 18:14:32 +01:00 (Europe/Madrid).
Actualización: 2026-12-13 18:39:45 +01:00 (Europe/Madrid).
Verificación: 2026-12-13 18:13:55–18:18:23 y 18:33:07–18:35:00 +01:00 (Europe/Madrid).
Base `fix/estabilizacion-ec752fa`, `f75eb57fba8aee9592acd033c2cf639947f040aa`. Código implementado y probado localmente, sin despliegue.

`node "$env:TEMP\opencode\est07-repro-d900f409.cjs" --events`, salida 1, PostgreSQL temporal eliminado. Eventos sintéticos firmados, dos reenvíos concurrentes por caso. Se simuló la interrupción dejando una fila sin procesar de una hora de antigüedad; para el segundo caso se interrumpió el servicio antes del recibo, tras confirmar la transacción. No se mató el proceso real.

```text
registered duplicates 2 processed false PENDING_PAYMENT PENDING RESERVED history 0 receipts 0
committed duplicates 2 processed false PAID SUCCEEDED APPLIED history 1 receipts 0
```

Esperado en ambos: evento procesado, pedido pagado, un historial y un recibo. El registro de Stripe por sí solo no prueba si el proveedor aceptó el correo.

## EST-07A · Esquema y lógica de recuperación (implementado)

Verificación 2026-12-13 18:16:43–18:35:00 +01:00 (Europe/Madrid). Migración `20261213171643_stripe_receipt_delivery`, esquema y lógica sobre `f75eb57`. El usuario confirma variables SMTP/Brevo en Render API (valores ocultos). La aplicación usa `BREVO_API_KEY` si tiene valor, de lo contrario SMTP.

- `node "$env:TEMP\opencode\est07a-d900f409.cjs"`: columnas, unicidad y ciclo de vida del recibo validados (salida 0).
- `npm.cmd run test -w @mordida/api -- --runInBand`: 325/325 pruebas API (incluidas 4 nuevas de `recoverUnsentReceipts`).
- `npm.cmd run build -w @mordida/api`, `npm.cmd run lint -w @mordida/api`: salida 0.
- `npm.cmd run test:e2e -- --output=test-results/est07-final`: 81 aprobadas, 1 omitida.
- `node "$env:TEMP\opencode\est06-d900f409.cjs" --events`: 7 casos aprobados.
- `node "$env:TEMP\opencode\est04-d900f409.cjs" --events`: 7 casos aprobados.
- `node "$env:TEMP\opencode\est05-d900f409.cjs" --events`: 5 casos aprobados.

Aplicar migración antes de usar el cliente regenerado. Para revertir, volver a la API anterior manteniendo columnas y registros. `recoverUnsentReceipts()` solo reenvía eventos con `processedAt` no nulo y `receiptSentAt` nulo; no reenvía ciegos eventos ya entregados. Pendiente: ejecutar `recoverUnsentReceipts` en producción tras desplegar, revisar envíos iniciados sin respuesta de Brevo y observar pedidos al reabrir.
