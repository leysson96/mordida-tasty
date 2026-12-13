# T7: persistencia normalizada del CRM

Documentado: 2026-12-03 09:53:49 +01:00 (Europe/Madrid).
Ultima edicion: 2026-12-03 10:07:15 +01:00 (Europe/Madrid).
Verificacion: 2026-12-03, ventana 09:53:49 a 10:07:15 +01:00 (Europe/Madrid).
Base: fix/search-brand-identity, 24c48f2, con cambios locales previos de T7.
Estado: pieza probada localmente; sin commit, push ni despliegue. T7 incompleta.

## Alcance

Tabla auxiliar OrderCustomerIndex, una fila por pedido, normalizada con los
helpers TypeScript existentes. No modifica datos originales, importes, estados
ni la consulta actual del CRM. No hay librerias ni endpoints nuevos.
La relacion no se incluye en respuestas HTTP.

Pedidos nuevos: escritura atomica en la transaccion existente. Historicos:
lotes explicitos de hasta 250 pedidos con FOR UPDATE SKIP LOCKED. Un lote
vacio no demuestra cobertura completa: puede haber filas bloqueadas.

Un trigger elimina la copia auxiliar si cambia nombre, email, telefono o postal,
incluida la anonimizacion. El bloqueo del pedido serializa backfill y cambios:
si backfill gana, la actualizacion elimina su copia; si pierde, lee los datos
nuevos. El borrado elimina el indice por FK CASCADE. Estados y precios no
invalidan el indice porque no contiene esos datos. No registrar valores de PII.

## Migracion y rollback

Migracion aditiva: tabla, indice, funcion y trigger, sin carga historica durante
el arranque. Solo pruebas en PostgreSQL temporal nativo; sin WSL/Docker/Render.
La futura consulta SQL exige cobertura completa; sigue desactivada. Collations
y desempates aun pendientes. El backfill de produccion no se ejecuta aqui.

Rollback: volver al codigo anterior, que ignora la tabla; conservar tabla y
trigger evita operaciones destructivas. Retirarlos exigiria otra migracion
revisada, nunca editar una ya aplicada. No se sobrescriben pedidos originales.

## Pruebas realizadas

- `npm.cmd run build -w @mordida/api`: exit 0.
- `npm.cmd run lint -w @mordida/api`: exit 0.
- `npm.cmd run test -w @mordida/api -- --runInBand`: exit 0, 34 suites,
  327 tests aprobados. Incluye normalizacion/limites/lote vacio, creacion de
  pedido y privacidad existentes. El log Z_DATA_ERROR pertenece al caso
  deliberado de cuerpo comprimido invalido, cuya suite pasa.
- `node scripts/verify-postgres-native.mjs --crm`: exit 0. PostgreSQL 16.16
  temporal, 16 migraciones aplicadas, incluida la nueva transaccional.
  Resultado emitido el 2026-12-03 10:06:40.491 +01:00 (Europe/Madrid).
- `git diff --check`: exit 0; avisos LF/CRLF, sin errores de whitespace.

Salida relevante real de las ejecuciones:

```text
Test Suites: 34 passed, 34 total
Tests:       327 passed, 327 total
Snapshots:   0 total
Time:        19.898 s, estimated 23 s
Ran all test suites.
CRM index persistence: PASS (atomic writes, privacy invalidation, rollback, locks, batches, cascade)
Temporary PostgreSQL stopped; no Windows service registered.
```

La prueba nativa verifica creacion anidada sin exponer la relacion por defecto,
rollback de alta y actualizacion, invalidacion de cada campo personal,
conservacion ante cambio de estado, lotes 2/1/0, lotes simultaneos sin duplicados,
fila bloqueada por otra transaccion, posterior cambio sobre una copia creada
con bloqueo y cascada. La prueba de privacidad en BD usa cambios equivalentes
de campos: no es una prueba HTTP integral del flujo de solicitud de borrado.
Las suites existentes del servicio y autorizacion de privacidad tambien pasan.

Idempotencia concurrente: `skipDuplicates` evita conflictos cuando otro lote
confirma despues del snapshot de seleccion; se devuelve el numero insertado
real, no el numero seleccionado. No interpretar cero como cobertura completa.

Se repiten las 146 comparaciones y 20 muestras del prototipo SQL anterior.
Con 10000 identidades: p95 referencia 613 ms, candidata 116 ms, solo fixture
Windows; los tiempos siguen usando la tabla temporal del prototipo, NO la
integracion final. Evidencia local generada, ignorada por Git:
[resultado JSON](../tmp/crm-pagination-results/1796288800491.json).

## Pendiente antes de publicar

Integrar lectura SQL con indice persistente y cobertura completa, mecanismo
operativo de backfill/reparacion sin trabajo no acotado por peticion, politica
de desempate y comprobacion de collations. Despues comparar respuesta/UI y
medir volumen sobre la integracion final. No activar lectura incompleta ni
publicar esta fase por separado como si la optimizacion estuviera terminada.

No se modificaron dependencias, precios, sesiones, interfaz o Render. La nueva
version del alta requiere aplicar la migracion antes de iniciar la API.
PostgreSQL temporal detenido y sin procesos postgres al comprobar a las
10:07:15 +01:00; no servicio instalado y sin WSL/Docker.
