# Estabilidad-T7: paginacion de invitados del CRM

Documentado: 2026-11-27 20:48:30 +01:00 (Europe/Madrid).
Ultima actualizacion: 2026-12-03 21:40:44 +01:00 (Europe/Madrid).
Pruebas de referencia CRM: 2026-11-27 20:44:32 a 20:48:30 +01:00 (Europe/Madrid).
Pruebas de entorno PostgreSQL: 2026-11-28 11:33:10 a 11:39:21 +01:00.
Base: 24c48f2, rama fix/search-brand-identity, con documentos/artefactos ajenos.
Estado: persistencia y lector SQL integrados en servicio, con flag desactivado
por defecto. Probados en BD temporal; activacion productiva pendiente.
Sin commit ni push. Schema/migracion aditivos y alta atomica locales.
Ninguna migracion aplicada en produccion por el agente.

## Avance de persistencia: 3 de diciembre

### Desempates, UI y recuperacion de interrupcion

Registro: 2026-12-03 21:40:44 +01:00 (Europe/Madrid).
Trabajo iniciado a las 20:11:08; interrumpido; reanudado a las 21:37:23.
Estas marcas delimitan ventanas de trabajo, no duracion continua de pruebas.
Usuario aprueba diferenciar por ID y, tras aclarar el uso en la ficha resumen,
ordena continuar. Hora exacta del mensaje de aprobacion: no registrada.

La consulta nueva ya contenia ORDER BY createdAt DESC, id COLLATE C DESC;
se confirma esa politica y agrega prueba real. ID no indica antiguedad: solo
desempata fechas identicas. Nombre y ultimo postal valido se seleccionan por
separado; un pedido posterior con postal invalido no borra el ultimo valido.
No se cambia el pedido ni la direccion usada para entregarlo. La ruta antigua
de fallback conserva su comportamiento historico; no se ha reescrito su
groupBy para imponer esta politica mientras SQL siga desactivado/no preparado.

36 comprobaciones repiten las seis combinaciones de orden en dos ordenes de
insercion (normal/inverso), con tres pedidos de la misma identidad y otra
identidad independiente. Misma fecha/hora, nombres/postales distintos, ultimo
postal invalido: seleccion estable, 3 entregados, 3003 centimos, 2 identidades
totales y todos los registros originales iguales antes/despues de leer CRM.

Primera ejecucion PostgreSQL: fixtures y desempates PASS, pero runner exit 1
al borrar carpeta temporal por EBUSY de Windows. Servidor ya detenido. Se
agregaron hasta cinco reintentos de limpieza, 200 ms de espera incremental,
conservando las comprobaciones de ruta y de servidor detenido. Al reanudar,
la carpeta anterior estaba eliminada, sin postgres ni servidor en puerto 3100.
Repeticion final: exit 0 y directorio de clusters vacio.

Resultado final nativo emitido el 2026-12-03 21:40:32.521 +01:00:
[JSON](../tmp/crm-pagination-results/1796330432522.json).
151 comparaciones, 36 comprobaciones de desempate, persistencia, cobertura,
CLI, compatibilidad y fallback aprobados. p95 Windows anterior/integrado:
58/13 ms con 1000 identidades, 740/157 ms con 10000 (10 muestras cada volumen).
No son mediciones de Render. API no modificada en este paso; las 367 pruebas,
lint/build de las 19:59 siguen siendo evidencia anterior, no una nueva corrida.

#### Pruebas de interfaz

Ejecutado admin-customers.spec.ts con Playwright/Chrome, un worker, escritorio
y movil; incluye caso tablet en proyecto desktop. Servidor Next local 3100,
API interceptada con fixtures, sin WSL/Docker. Se uso el CLI instalado en el
workspace web y NODE_PATH de ese workspace, sin instalar dependencias.
La primera invocacion fallo por buscar el CLI en node_modules raiz; corregida
la ruta, todas las pruebas aplicables terminaron correctamente.

```text
1 skipped
9 passed (41.0s)
CRM ties: PASS (36 repeated checks, reverse insertion, separate identities, original orders unchanged)
Temporary PostgreSQL stopped; no Windows service registered.
```

Hora exacta de inicio/fin Playwright: no registrada. Capturas generadas entre
20:13:54 y 20:14:19 +01:00 el 2026-12-03. No se repitieron al reanudar; se
inspeccionaron las capturas desktop/mobile de invitados a las 21:40 aprox.
Se validan listado/detalle, filtros/paginacion, enmascarado, separacion de
invitados/registrados, sesion expirada y ausencia de overflow/errores capturados.
La omision es el caso tablet duplicado en el proyecto movil, no un fallo.
El distintivo Next de desarrollo no representa UI de produccion.

- [Invitados escritorio](../tmp/crm-pagination-results/audit-artifacts/t17-crm-desktop-guest-list.png).
- [Invitados movil](../tmp/crm-pagination-results/audit-artifacts/t17-crm-mobile-guest-list.png).
- [Detalle tablet](../tmp/crm-pagination-results/audit-artifacts/t17-crm-desktop-tablet-detail.png).

Estas capturas se guardan bajo tmp para no sobrescribir artefactos previos del
worktree. No prueban el trayecto completo navegador-API-BD real. Pendientes:
preparar activacion/operacion efectiva de collations y reparacion, prueba E2E
real y revision final. No activar Render, publicar ni dar toda T7 por cerrada.

### Compatibilidad SQL: actualizacion de las 19:59

Verificacion: 2026-12-03 19:55:43 a 19:59:07 +01:00 (Europe/Madrid).
Se agrega [guest-customer-sql-readiness.ts](../apps/api/src/admin-customers/guest-customer-sql-readiness.ts).
Consulta solo metadatos de dos collations en el schema actual: proveedor ICU,
determinismo desactivado, ausencia de reglas personalizadas, locale esperado,
version registrada igual a version actual y existencia del indice persistente.
Nombre usa es-u-ks-level1; claves usan locale efectivo de Intl.Collator de Node.
No se crea ni se refresca ningun objeto de BD durante peticiones HTTP.

Con flag activo y prerrequisitos incompatibles/ausentes, servicio vuelve al
lector anterior. La comprobacion se realiza por peticion sin cache persistente
que pudiera conservar un resultado obsoleto; una consulta adicional de catalogo
acotada precede al SQL de cobertura/pagina. Flag apagado, registrados e invitados
desactivados no ejecutan este control. Errores reales de conexion siguen visibles.

CLI incorpora --check-sql: lectura, salida 0 si ready y 2 si pendiente; combinar
con --apply es rechazado antes de conectar. Conserva control de destino. El
resultado solo evalua prerrequisitos, NO cobertura de pedidos ni interfaz.
Ejecutarlo desde el runtime de la API; el locale de otro ordenador puede diferir.

Fuentes oficiales consultadas el 2026-12-03 durante esta revision:
[pg_collation PostgreSQL 16](https://www.postgresql.org/docs/16/catalog-pg-collation.html)
y [funciones de informacion](https://www.postgresql.org/docs/16/functions-info.html).
La version almacenada y la version actual del proveedor permiten detectar
cambios locales; esto no certifica equivalencia de todos los caracteres Unicode
entre las versiones ICU de Node y PostgreSQL. Las fixtures verifican casos del
contrato; la validacion de Render y su preparacion no se han realizado.

Evidencia: build/lint exit 0; suite API exit 0, 38 suites/367 tests. Prueba nativa
confirma configuracion ausente, ICU correcta, proveedor libc incompatible,
fallback del servicio y CLI read-only. Casos unitarios de idioma/versions/
reglas/provider/duplicados y tabla ausente rechazados. El fixture sustituye
temporalmente la collation en la BD de pruebas y restaura la correcta.

```text
Test Suites: 38 passed, 38 total
Tests:       367 passed, 367 total
Snapshots:   0 total
Time:        19.425 s, estimated 26 s
Ran all test suites.
CRM SQL readiness: PASS (missing, compatible ICU, incompatible provider, service fallback, read-only CLI)
Temporary PostgreSQL stopped; no Windows service registered.
```

Se repiten las 151 comparaciones, tests de persistencia/CLI y 20 mediciones.
p95 anterior/integrado: 53/13 ms (1000 identidades), 650/158 ms (10000).
Resultado emitido el 2026-12-03 19:59:01.227 +01:00 (Europe/Madrid):
[JSON generado](../tmp/crm-pagination-results/1796324341227.json).
Datos sinteticos, Windows; no memoria Render ni carga HTTP concurrente.
Sin dependencias nuevas, commit, push ni cambios de produccion.

Pendientes: acuerdo del desempate por ID, preparacion efectiva de collations
en servidor, politica de reparacion y UI. No marcar T7 como terminada por
tener un fallback: con prerrequisitos ausentes el consumo anterior permanece.

### Integracion del servicio: actualizacion de las 19:49

Verificacion: 2026-12-03 19:47:46 a 19:49:55 +01:00 (Europe/Madrid).
Se conecta readGuestCustomerPage en AdminCustomersService para invitados.
Solo se activa con CRM_GUEST_SQL_ENABLED=true validado como boolean por la
configuracion existente. Ausencia, false o valor distinto mantienen desactivada
la ruta nueva. No se agrega una variable obligatoria ni se toca el arranque.

Indice completo: responde SQL sin materializar los grupos antiguos. Indice
incompleto (null): consulta anterior para mantener datos y totales completos.
Un error de BD no se disfraza de lista vacia ni se silencia con fallback.
Registrados y autorizacion no cambian. No se escribe ni se hace backfill en
la peticion HTTP. Las collations solo estan creadas en el fixture temporal:
NO habilitar la variable en Render hasta completar la preparacion pendiente.

Pruebas:

- 357 tests en 37 suites, exit 0. Incluyen flag apagado/encendido, cobertura
  incompleta, errores SQL, registrados y configuracion ausente/valores distintos.
- Build y lint API: exit 0.
- PostgreSQL nativo --crm: exit 0. 151 casos comparan lector y servicio integrado
  con servicio antiguo; no se llama a groupBy con cobertura completa. Casos
  adicionales de fallback comparan respuesta completa ante faltantes, incluso
  con busqueda sin coincidencias. CLI, privacidad/invalidacion y cobertura pasan.
- Medicion ahora a traves del servicio integrado: diez muestras alternadas
  por volumen. p95 anterior/integrado: 63/13 ms con 1000 identidades, 689/147 ms
  con 10000 identidades. Solo Windows/fixtures, no memoria o rendimiento Render.
- Resultado emitido: 2026-12-03 19:49:50.487 +01:00 (Europe/Madrid).
  [JSON local](../tmp/crm-pagination-results/1796323790488.json).

```text
Test Suites: 37 passed, 37 total
Tests:       357 passed, 357 total
Snapshots:   0 total
Time:        26.299 s
Ran all test suites.
```

Limites pendientes: collations/ICU compatibles con Node en servidor,
aprobacion del desempate por ID, politica operativa de reparacion y pruebas
UI del servicio integrado. El flag puede desactivarse para volver a la lectura
anterior sin borrar el indice. No se afirma T7 completa ni lista para activar.
Produccion intacta; sin commit/push. Z_DATA_ERROR en la suite corresponde al
caso deliberado de compresion invalida, no a fallo de estas pruebas.

### Operacion del indice: actualizacion de las 16:10

Verificacion: 2026-12-03 15:29:13 a 16:10:29 +01:00 (Europe/Madrid).
[Comando, salvaguardas y evidencia](./T7_OPERACION_INDICE_CRM.md).
Se agrega mantenimiento explicito limitado, con chequeo de destino y lectura
por defecto. 347 tests API, lint/build y CLI real en PostgreSQL temporal pasan.
Las 151 comparaciones SQL tambien pasan. Sin commit/push/despliegue. La API
aun conserva la lectura anterior; no presentar el comando como activacion.

### Lectura y cobertura: actualizacion de las 10:20

Revision/pruebas: 2026-12-03 10:13:52 a 10:20:10 +01:00 (Europe/Madrid).
Estado: local probado, sin commit/push/despliegue. Servicio HTTP anterior intacto.

La consulta se extrae a [guest-customer-page.ts](../apps/api/src/admin-customers/guest-customer-page.ts),
compilada por Nest/TypeScript. El evaluador ya no conserva otra copia de la
consulta ni usa _CrmFixtureProjection: ejecuta este lector sobre la tabla
OrderCustomerIndex de la migracion real. Sin nuevas dependencias.

Cobertura global de invitados y resultados comparten el snapshot de UNA
sentencia PostgreSQL. Un invitado sin indice devuelve null (optimizacion no
disponible), no una pagina vacia ni importes parciales. Los pedidos registrados
no bloquean cobertura. El orden de jsonb_agg se especifica explicitamente.
Parametros de busqueda/limites siguen ligados; orden limitado a enums.
Se validan limites y enteros seguros; la salida conserva fechas, ID, mascaras
y centimos. No se silencian errores SQL ni se consulta/escribe por cada fila.

Comprobaciones nativas: indice ausente, busqueda sin coincidencias con indice
incompleto, registro ajeno a invitados, anonimizacion/invalidation, reparacion
por lote y borrado. Se repiten persistencia, rollback y concurrencia previos.
Solo fixtures sinteticas en PostgreSQL 16.16 temporal nativo, sin WSL/Docker.

Resultados reales:

```text
Test Suites: 35 passed, 35 total
Tests:       338 passed, 338 total
Snapshots:   0 total
Time:        16.176 s, estimated 21 s
Ran all test suites.
CRM index persistence: PASS (atomic writes, privacy invalidation, rollback, locks, batches, cascade)
CRM coverage: PASS (missing, filtered, registered, anonymized, repaired, deleted)
Temporary PostgreSQL stopped; no Windows service registered.
```

- `npm.cmd run build -w @mordida/api`: exit 0.
- `npm.cmd run lint -w @mordida/api`: exit 0.
- `npm.cmd run test -w @mordida/api -- --runInBand`: exit 0 final.
  Primera ejecucion fallo porque la nueva suite no cargaba reflect-metadata
  antes del DTO decorado; se corrigio su bootstrap y repitio TODA la suite.
  Z_DATA_ERROR sigue siendo el caso deliberado del test de compresion invalida.
- `node scripts/verify-postgres-native.mjs --crm`: exit 0, 151 comparaciones.
  Resultado emitido el 2026-12-03 10:19:02.028 +01:00 (Europe/Madrid).
- `git diff --check`: exit 0, solo avisos de conversion LF/CRLF.

| Identidades / pedidos | Muestras | p95 anterior | p95 lector persistente |
| --- | --- | --- | --- |
| 1000 / 2000 | 10 | 62 ms | 14 ms |
| 10000 / 20000 | 10 | 629 ms | 131 ms |

[JSON local generado](../tmp/crm-pagination-results/1796289542029.json).
Muestras secuenciales alternadas, Windows/Node, no pico ni memoria Render.
No se incluye coste de poblacion/backfill ni se prueba carga concurrente HTTP.
El p95 con diez muestras es el maximo observado. Comparaciones de respuesta
completa contra el servicio actual, no solo conteos.

Pendiente: aprobar desempate por ID en fechas iguales; validar/provisionar
collations ICU (ahora solo creadas en fixture), operar backfill/reparacion con
limites y conectar lector con fallback correcto ante null. No activar sin
estos controles. Las pruebas de interfaz/end-to-end del servicio integrado
siguen pendientes. No se presenta T7 como lista para publicar.

### Persistencia: evidencia anterior de las 10:07

Revision/pruebas: 2026-12-03 09:53:49 a 10:07:15 +01:00 (Europe/Madrid).
[Plan, rollback y resultados](./T7_PERSISTENCIA_CRM.md): 327 tests API, lint,
build, migracion y pruebas nativas de lotes/invalidacion/rollback/cascada pasan.
Prototipo repetido con 146 comparaciones. La medicion sigue separada de la
integracion final. Falta lectura con cobertura completa, desempates y collations.
Los apartados del 2 de diciembre siguientes son evidencia historica.

## Avance SQL: 2 de diciembre

Revision/implementacion/pruebas: 2026-12-02 10:24:41 a 10:57:39 +01:00
(Europe/Madrid). Resultado medido emitido a las 10:51:10.990 +01:00.

Se agrega [evaluate-crm-pagination.cjs](../scripts/evaluate-crm-pagination.cjs)
y el modo --crm al runner nativo. Compila previamente la API y compara el
servicio real compilado (con Prisma real) con una candidata SQL parametrizada.
Antes de escribir exige loopback, usuario/base exclusivos, ruta temporal
permitida, data_directory coincidente y tabla Order inicialmente vacia.

El prototipo utiliza una tabla de proyeccion exclusivamente en la BD de prueba.
Normaliza email, telefono, nombre y postal con los helpers actuales de Node;
no intenta emular libphonenumber-js con regex SQL. La consulta agrupa, cuenta,
elige los datos recientes y pagina en PostgreSQL, devolviendo solo la pagina.
Conserva busqueda en campos originales previa a agregacion, ID, mascaras,
importes, promedio, metadatos de pagina y semantica de orden de invitados.

Collations ICU de prueba: es-u-ks-level1 para nombres y es-ES para las claves,
segun el locale observado de Node. Agrupacion de identidad binaria (C), no
collation insensible que fusionaria claves distintas. SQL dinamico limitado a
fragmentos de orden enumerados y locale del entorno validado; busqueda/limites
son parametros, incluidos patrones de prueba con comillas y caracteres SQL.

### Resultados reales

- 146 comparaciones funcionales aprobadas contra la respuesta completa actual.
  Incluyen vacio, deshabilitado, filtros, ordenes, paginas fuera de rango,
  contactos equivalentes, telefono internacional/invalido, nombres espanoles,
  datos anonimizados y exclusion de clientes registrados de la lista invitada.
- Dos volumenes, 10 muestras por volumen alternando el orden de ejecucion.
  Cada muestra compara tambien la respuesta anterior y candidata.

| Invitados | Pedidos | Grupos materializados por API anterior | Items devueltos por candidata | p95 anterior | p95 candidata |
| --- | --- | --- | --- | --- | --- |
| 1000 | 2000 | 2000 | 25 | 55 ms | 12 ms |
| 10000 | 20000 | 20000 | 25 | 595 ms | 148 ms |

El p95 por nearest-rank sobre 10 muestras coincide con el maximo de esas
muestras. No es una estimacion estadistica de produccion. Las mediciones son
secuenciales en un mismo proceso Node 22.19.0/Windows, con GC previo a cada
operacion y PostgreSQL 16.16 local. No incluyen el coste de crear/backfillear la
proyeccion ni prueban escrituras concurrentes. Para 10000 invitados el delta
de heap observado fue 20.37-37.84 MiB en la anterior y 0.35-0.36 MiB en la
candidata; no son picos de memoria ni ahorro de RAM de Render. El RSS del
proceso compartido fluctua y no permite concluir una reduccion independiente.

Evidencia JSON local: tmp/crm-pagination-results/1796205070991.json (excluida
de Git, sin contactos reales). La proyeccion/BD fue eliminada al terminar;
no quedan procesos PostgreSQL activos. Cluster observado: 93 MiB con fixtures.

Otros checks del dia: build API aprobado, 31 tests CRM (3 suites) aprobados,
lint API y node --check de scripts correctos. No se repiten E2E web ni tests
ajenos: no se modifica aun la consulta usada por la aplicacion.

```powershell
npm.cmd run build -w @mordida/api
node scripts/verify-postgres-native.mjs --crm
```

### Lo que NO esta terminado

El PASS del prototipo significa paridad del corpus de prueba, no T7 lista
para desplegar. El archivo de servicio, schema y migraciones siguen intactos.

1. Integrar almacenamiento persistente de datos derivados. Candidato a revisar:
   tabla por Order.id con FK/cascada, identidad normalizada y nombre/postal;
   evita sobrescribir datos originales y exponer columnas nuevas por defecto.
   La tabla _CrmFixtureProjection actual NO es una migracion de produccion.
2. Escritura atomica al crear pedidos y sincronizacion al anonimizar/eliminar;
   backfill idempotente por lotes y proteccion frente a carreras con privacidad.
   No basta con copiar historicos una vez ni permitir que un join silencie filas
   sin proyeccion. Verificar cobertura antes de activar la consulta nueva.
3. Decidir empate de timestamps: candidata usa id de pedido descendente para
   nombre/postal; anterior depende del orden de groupBy. Se solicito al usuario
   confirmar el desempate estable. No afirmar equivalencia universal para ese
   caso ambiguo; no se ha cambiado en produccion ni en el servicio actual.
4. Verificar ICU/collations del entorno de destino antes de una migracion real;
   no asumir igualdad entre Windows y Render, ni que todas las cuentas tienen
   los mismos permisos para crear collations.
5. Pruebas de backfill reanudado, privacidad concurrente y pipeline de escrituras,
   integracion de servicio, E2E CRM y autorizacion final de publicacion.

Referencia tecnica consultada el 2: https://www.postgresql.org/docs/16/collation.html.
Las secciones del 27/28 siguientes son historia y reglas de referencia.

## Avance de entorno: 28 de noviembre

PostgreSQL 16.16 nativo Windows disponible y probado sin WSL/Docker ni servicio
permanente. Dos ciclos de arranque, autenticacion, 15 migraciones, apagado y
limpieza aprobados. No quedan procesos PostgreSQL activos. Runtime 124 MiB;
cluster temporal 49 MiB, eliminado al terminar. Ver [guia y evidencia](./POSTGRES_NATIVE_PRUEBAS.md).
La falta de BD de pruebas ya no bloquea T7. La consulta optimizada y su prueba
de volumen/paridad siguen pendientes; no confundir este smoke con T7 terminada.

## Alcance aprobado

Optimizar la lista de invitados existente; no crear otro CRM, fusionar clientes,
alterar pedidos, importes, sesiones, permisos ni iniciar audio. Referencia:
[Estabilidad-T7](../specs/estabilidad-produccion-fase2.md).

## Codigo y reglas observados

El servicio usa groupBy de pedidos anonimos (userId=null), trae todos los
grupos, normaliza identidad en JS, acumula un Map, ordena y aplica slice.
Por tanto, el coste en memoria de API crece con todos los grupos del filtro,
no solo con el tamano de pagina. No se ha medido un incidente de produccion.

- Identidad: correo trim/lowercase y telefono valido mediante libphonenumber-js
  con pais ES por defecto; si no es valido, conserva el telefono trim como clave.
- ID publico: SHA-256 de correo, separador nulo y telefono; primeros 10 digitos
  hexadecimales. Nombre/codigo postal no participan en esa identidad.
- Gasto y entregados: solo DELIVERED; cancelados se cuentan por separado.
  Promedio en centimos con Math.round; no pasar a coma flotante monetaria.
- Nombre: el del grupo mas reciente; codigo postal: ultimo valido, aunque el
  pedido mas reciente no tenga uno valido. Fechas incluyen todos los estados.
- Busqueda: se aplica a los pedidos antes de agrupar, no despues a una ficha
  consolidada. Cambiarlo alteraria totales y seria un cambio funcional.
- LAST_LOGIN_AT en invitados ordena actualmente por ultima fecha de pedido;
  la respuesta lastLoginAt sigue null. Se preserva como comportamiento actual,
  no se presenta como un acceso real del cliente.
- Empates de orden principal: email y telefono ascendentes incluso con orden
  principal descendente. Nombre usa locale es con sensitivity base.
- Existe ambiguedad heredada cuando dos grupos de una identidad tienen el mismo
  timestamp maximo y distintos nombres/postales: prevalece el primero recibido
  por groupBy, sin orden explicito. Antes de SQL se necesita una regla revisable,
  no inventar equivalencia determinista donde hoy no la hay.

## Primera implementacion: pruebas de referencia

Se agregan 15 casos a
[admin-customers.service.spec.ts](../apps/api/src/admin-customers/admin-customers.service.spec.ts),
sin tocar el servicio. Cubren vacio/deshabilitado, contactos equivalentes,
identidades distintas con mismo nombre/telefono, ID estable, telefonos invalidos,
enmascaramiento, importes/redondeo, nombre/postal recientes, solo cancelados,
paginas con empates y pagina fuera de rango, orden espanol, orden por fecha,
busqueda previa a agregacion y fechas de agregado ausentes.

Resultados:

```text
npm run test -w @mordida/api -- --runInBand admin-customers
Test Suites: 3 passed, 3 total
Tests:       31 passed, 31 total
npm run lint -w @mordida/api
Exit code: 0
```

Las tres suites incluyen autorizacion y detalle existentes. Prisma esta
simulado: estas pruebas fijan contratos de servicio y argumentos de consulta,
NO ejecutan filtrado, orden ni rendimiento de PostgreSQL. No se midieron
1000/10000 identidades en BD ni se repitio toda la suite API o E2E.

## Implementacion pendiente y herramientas

1. Mantener TypeScript/Nest, Prisma y libphonenumber-js existentes; no hace falta
   introducir otra libreria o actualizar el stack para esta tarea.
2. Preparar campos derivados de identidad normalizada, si se confirma necesarios,
   para agrupar/paginar en SQL sin simular el parser telefonico con regexp.
   Order ya normaliza nuevos contactos, pero no garantiza todos los historicos
   ni la misma representacion de datos anonimizados; no asumir que basta agrupar
   los valores originales para conservar la identidad actual.
3. Antes de cualquier migracion: propuesta aditiva, backfill idempotente por
   lotes, reanudacion, indices, escritura de nuevos pedidos y anonimizado de
   privacidad coherentes. No sobrescribir datos originales ni ejecutar backfill
   real por defecto. Es un candidato de diseno, no schema implementado/aprobado.
4. Query parametrizada con agregacion, conteo y pagina en BD; considerar snapshot
   consistente entre conteo y pagina. Conservar filtro previo y desempates.
   Comprobar collation PostgreSQL/ICU frente al orden actual de Node; no sustituir
   es/base por lower/unaccent, que puede perder la distincion n/ene.
5. PostgreSQL aislado con datos sinteticos: paridad completa de respuestas,
   privacidad, ausencia de duplicados/omisiones y 1000/10000 identidades para
   medir consultas, RSS y latencias. Incluir datos internacionales, anonimizado
   y empates de timestamp antes de aceptar nueva consulta.
6. Despues: tests API, lint/build y E2E CRM. Publicar solo con autorizacion y
   sin mezclar audio o migraciones de herramientas en ese cambio.

## Entorno pendiente

Nota historica del 27: la falta de instancia descrita abajo queda resuelta por
el entorno nativo del 28. No pedir al usuario que instale WSL/Docker o aporte
una BD externa para repetir ese paso. Se conserva el diagnostico inicial.

Get-Command postgres/psql/pg_ctl y consulta de servicios *postgres* no localizaron
una instancia local. Esto no descarta una BD externa disponible. Se ha preguntado
al usuario por PostgreSQL de pruebas separado, sin pedir secretos en el chat.
No se instalaron WSL, Docker ni servicios. No se leyo DATABASE_URL para usarla
como permiso de acceso: no se conecto a ninguna BD.

Falta confirmar el entorno aislado antes de validar SQL. Mientras tanto, la
consulta productiva sigue intacta. T7 no esta terminada ni lista para desplegar;
la caracterizacion completada permite continuar con datos de referencia claros.
