# T7: operacion acotada del indice CRM

Documentado: 2026-12-03 16:10:29 +01:00 (Europe/Madrid).
Ultima edicion: 2026-12-03 21:40:44 +01:00 (Europe/Madrid).
Verificacion: 2026-12-03 15:29:13 a 16:10:29 +01:00 (Europe/Madrid).
Base: fix/search-brand-identity sobre 24c48f2, con cambios locales de T7.
Estado: probado local; sin commit, push ni despliegue. NO ejecutar en Render aun.

## Comando preparado

Entrada: [crm-index-maintenance.ts](../apps/api/src/admin-customers/crm-index-maintenance.ts).
Implementacion: [order-customer-index.ts](../apps/api/src/common/order-customer-index.ts).
Usa Prisma/TypeScript existentes; ninguna dependencia, servicio o cron nuevo.

Tras compilar API, desde la raiz del repositorio:

```text
node apps/api/dist/src/admin-customers/crm-index-maintenance.js --help
node apps/api/dist/src/admin-customers/crm-index-maintenance.js --expect-host HOST_ESPERADO --expect-database BASE_ESPERADA
node apps/api/dist/src/admin-customers/crm-index-maintenance.js --expect-host HOST_ESPERADO --expect-database BASE_ESPERADA --apply --batch-size 100 --max-batches 10
```

HOST_ESPERADO y BASE_ESPERADA son marcadores, no destinos reales. La variable
DATABASE_URL debe estar configurada previamente en el entorno autorizado: no
pegarla en el comando, informes ni chat. El comando no carga archivos .env.
Valida host/base de la URL y base/schema realmente conectados antes de operar.
Limita su pool a una conexion, desconectandola en finally incluso ante fallo.

- Sin --apply: solo comprueba cobertura, sin transacciones de escritura.
- Con --apply: procesa lotes atomicos de 1..250 pedidos, maximo 1..20 lotes.
- Valores predeterminados: 100 pedidos y 10 lotes; como maximo 1000 inserciones.
- Detiene el bucle ante cero progreso, sin reintentos infinitos. No deduce
  cobertura a partir de ese cero: vuelve a consultar existencia de faltantes.
- Informa solo modo, cobertura, filas insertadas y lotes; sin datos de cliente,
  contrasenas, URLs ni mensajes SQL potencialmente sensibles en errores.
- Salida 0: cobertura completa en el momento comprobado; 2: sigue pendiente
  (limite o filas bloqueadas); 1: error de configuracion/ejecucion.
- Los lotes confirmados se conservan si una ejecucion posterior falla. Volver a
  ejecutar continua los faltantes; no rehace todo ni altera pedidos originales.

La cobertura del mantenimiento incluye todos los pedidos. El lector optimizado
comprueba especificamente invitados en su mismo snapshot; ninguna comprobacion
externa garantiza que no aparezcan nuevas invalidaciones despues. No activar
el lector basandose solo en un codigo 0 historico.

La limitacion es de trabajo/filas y memoria de aplicacion, no una promesa de
latencia constante del servidor: buscar faltantes puede recorrer datos en BD.
No se ejecuta en arranque ni dentro de peticiones HTTP. No se ha configurado
una tarea automatica ni aplicado el backfill en produccion.

## Evidencia

- Build API y lint API: exit 0.
- Suite completa API: exit 0, 36 suites y 347 tests.
- Runner nativo --crm: exit 0; CLI probado como proceso real contra la base
  temporal. Verifica help, rechazo sin destino, host incorrecto y limites
  invalidos; modo lectura sin cambios; ejecucion parcial con exit 2; reanudacion
  con exit 0 y repeticion idempotente sin inserciones.
- Persistencia, rollback, concurrencia, invalidacion y cobertura siguen pasando.
- 151 comparaciones SQL contra servicio anterior; 1000/10000 identidades.
- Resultado nativo: 2026-12-03 16:10:02.391 +01:00 (Europe/Madrid).
  [JSON generado local](../tmp/crm-pagination-results/1796310602392.json).

```text
Test Suites: 36 passed, 36 total
Tests:       347 passed, 347 total
Snapshots:   0 total
Time:        20.753 s
Ran all test suites.
CRM maintenance CLI: PASS (read-only default, target guard, limits, resumability, idempotency)
CRM index persistence: PASS (atomic writes, privacy invalidation, rollback, locks, batches, cascade)
CRM coverage: PASS (missing, filtered, registered, anonymized, repaired, deleted)
Temporary PostgreSQL stopped; no Windows service registered.
```

El log Z_DATA_ERROR corresponde a la prueba deliberada de cuerpo comprimido
invalido; esa suite pasa. No se ha auditado nuevamente seguridad de dependencias.
Medicion local de lector, diez muestras por volumen: p95 anterior/candidato
88/18 ms (1000 identidades), 693/204 ms (10000). No es memoria ni carga de Render,
no incluye backfill y no demuestra ausencia de errores futuros.

## Lo que falta

Actualizacion verificada 2026-12-03 19:55:43 a 19:59:07 +01:00 (Europe/Madrid):
se puede agregar --check-sql al comando de comprobacion para revisar requisitos
de ordenacion, sin escribir. No puede combinarse con --apply. Devuelve ready
y locale del proceso, nunca datos de clientes. Se debe ejecutar en el mismo
runtime/configuracion que la API, no inferir compatibilidad Render desde Windows.
El servicio ya mantiene la ruta anterior cuando este control devuelve false.
No crea collations ni convierte un resultado ready en prueba de cobertura.

Desempate aprobado y probado el 2026-12-03 (36 comprobaciones nativas).
Falta preparar/verificar collations en el runtime destino y
aprobar activacion del lector. Conexion con fallback implementada y probada
localmente a las 19:49:55 +01:00: [evidencia](./VERIFICACION_T7_CRM.md).
CRM_GUEST_SQL_ENABLED permanece desactivado por defecto; no habilitarlo en
Render hasta preparar collations. Definir operacion de
reparacion tras invalidaciones sin cargar las peticiones del restaurante.
Luego pruebas del servicio integrado y de interfaz. T7 aun no lista para
publicar; T9 audio permanece despues de su cierre.
