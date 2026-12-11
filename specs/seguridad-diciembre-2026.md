# Seguridad diciembre: ultimas versiones y compatibilidad

Documentado: 2026-12-05 12:26:04 +01:00 (Europe/Madrid).
Ultima edicion: 2026-12-11 22:11:36 +01:00 (Europe/Madrid).
Auditoria de preparacion: 2026-12-05 12:23:44 a 12:26:04 +01:00 (Europe/Madrid).
Reconfirmacion GitHub y estado: 2026-12-05 12:39:04 a 12:42:33 +01:00 (Europe/Madrid).
Base local: fix/search-brand-identity sobre 24c48f2, CRM y cambios ajenos pendientes.
Estado: T1/T2/T3/T4 completadas localmente. T5 autorizada por el usuario,
preparando commit/push solo de seguridad. Despliegue Render a cargo del usuario.
Sin publicacion. [Evidencia T4](../docs/SEG_DIC_T4_2026-12-11.md).
T3 final verificada el 2026-12-11; [evidencia](../docs/SEG_DIC_T3_2026-12-11.md).
T2 verificada el 2026-12-06 10:34:02-10:42:47 +01:00; sin commit/push.
[Evidencia T2](../docs/SEG_DIC_T2_2026-12-06.md). Glob permanece para T3.
Verificacion T1: 2026-12-05 20:14:51 a 20:17:03 +01:00 (Europe/Madrid).
Sin commit ni publicacion. [Evidencia T1](../docs/SEG_DIC_T1_2026-12-05.md).
Main remoto reconfirmado hoy por API autenticada: 24c48f23b557e2754887e139878d1827f9c506f8.
Esta es la hoja de ruta unica vigente para seguridad; no crear otra numeracion.

## Problemas confirmados en GitHub

Consulta GET commits/main y dependabot/alerts?state=open&per_page=100:
HTTP 200 en ambas, dos alertas abiertas. Son datos actuales de esta consulta;
no se modificaron ni descartaron avisos. Fechas de creacion siguientes en UTC,
tal como las devuelve GitHub, distintas de la hora de esta auditoria.

| Alerta | Creada por GitHub (UTC) | Problema | Severidad | Ruta local afectada |
| --- | --- | --- | --- | --- |
| [#48](https://github.com/leysson96/mordida-tasty/security/dependabot/48) | 2026-12-01 21:05:24Z | minimatch: coste cuadratico compilando patrones wildcard largos, GHSA-cf2h-pxjq-68xw | Alta | typescript-estree -> minimatch 11.0.4 |
| [#49](https://github.com/leysson96/mordida-tasty/security/dependabot/49) | 2026-12-01 23:51:09Z | glob: limite insuficiente de expansion en ignore, GHSA-qxr8-q827-836c | Moderada | Nest CLI -> glob 14.0.5 |

Ambas desarrollo/transitivas, package-lock.json. Los otros avisos npm de esta
hoja tambien deben resolverse, aunque no figuren entre estos dos de Dependabot.
No se ha demostrado una intrusion ni una caida actual de Render.

## Estado y orden de ejecucion

| Paso | Estado actual | Resultado exigido para avanzar |
| --- | --- | --- |
| SEG-DIC-T1: aislamiento | Completado local | Worktree nuevo basado en main confirmado, sin CRM ni secretos |
| SEG-DIC-T2: parches prioritarios | Completado local | cross-spawn/terser/minimatch corregidos con contrato probado |
| SEG-DIC-T3: glob y consumidores | Completado local | Glob15.0.3, Jest30.5.2, audit0 y 303 tests con cobertura aprobados |
| SEG-DIC-T4: validacion completa | Completado local | Instalacion normal, audit0, 303 tests API, 81 E2E passed/1 skip, lint/builds aprobados |
| SEG-DIC-T5: entrega | Autorizada, preparacion del commit | Solo seguridad en commit/push; verificar cierre remoto despues |

Los cinco pasos son de SEGURIDAD. No confundirlos con CRM T7 ni audio T9.
No se declara completado un paso por editar este documento.

## Flujo

```text
SECUENCIA
1. Verificar main/avisos -> crear rama y worktree aislados.
2. Evaluar latest y consumidores -> elegir candidato compatible con evidencia.
3. Actualizar paquete/grupo -> ejecutar su regresion y revisar grafo.
4. Instalacion limpia -> auditorias -> lint/tests/build/E2E -> revision del diff.
5. Autorizacion del usuario -> commit/push solo seguridad -> comprobar GitHub.
6. Usuario despliega Render -> registra resultado -> revalidar y retomar CRM.

DECISIONES
latest compatible? --no--> evaluar padre/migracion o excepcion soportada
       | si                       | sin solucion aprobada: no forzar
       v                          v
pruebas dirigidas -> pasan? --no--> corregir y repetir
       | si
quedan rutas vulnerables? --si--> inventariar y resolver; no cerrar entrega
       | no
validacion completa pasa? --no--> detener publicacion y corregir
       | si
autorizacion de push? --no--> dejar local y entregar evidencia
       | si
push -> confirmar alertas; despliegue Render separado a cargo del usuario
```

## Objetivo y limites

Corregir los avisos usando las ultimas versiones generales cuando su contrato
sea compatible con los consumidores. No confundir la version mas nueva con
compatibilidad demostrada. No forzar APIs incompatibles para limpiar un audit.
CRM T7/audio pausados; el checkpoint CRM_PAUSA_2026-12-04.md se conserva en
el workspace original, fuera de este parche de seguridad.
Sin cambios de negocio, sesiones, precios, migraciones de BD ni Render.
No leer/copiar .env. Ningun secreto en el worktree de pruebas o commit.

Esta preparacion actualiza el plan del 4: la informacion de advisories cambio.
No se ejecutaron exploits ni instalaciones; solo registro npm, codigo local,
avisos oficiales y auditoria npm read-only.

## Resultado actualizado

npm audit --json: exit 1, 36 nodos afectados (11 critical, 2 high, 23 moderate).
npm audit --json --omit=dev: exit 0, cero avisos. Diez avisos raiz en cuatro
paquetes: cross-spawn 3, glob 2, minimatch 4, terser 1. El conteo de nodos
incluye propagacion a consumidores y no son 36 fallos independientes.
El audit npm de este apartado se ejecuto entre 12:23:44 y 12:26:04 +01:00.
Dependabot se reconfirmo despues (cabecera); no se repitio npm por editar la
hoja a las 12:42. No se audito Render.

Nuevos respecto de la consulta del 4:

- [Glob GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g):
  rango <=14.0.5. Ahora incluye las copias 7.2.3 de Jest/test-exclude. La nota
  del 4 de dejarlas fuera de estos avisos deja de ser valida para este aviso.
- [Cross-spawn GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f):
  alto, linea 7 anterior a 7.1.1; 7.1.2 sigue siendo candidato parcheado.
- [Minimatch GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w):
  bajo, 11.0.6..11.0.9. Ahora tambien se debe actualizar 11.0.9 bajo glob,
  no solo 11.0.4 de typescript-estree. Parche 11.0.10.

## Ultimas versiones verificadas en npm

Consulta al dist-tag latest del registro npm el 5 de diciembre:

| Paquete | Instalado relevante | Latest | Evaluacion / destino |
| --- | --- | --- | --- |
| minimatch | 11.0.4 y 11.0.9 | 11.0.10 | Actualizar ambas rutas modernas |
| glob | 14.0.5 y 7.2.3 | 15.0.0 | Evaluar Nest y consumidores modernos; no override global sobre 7 |
| cross-spawn | 7.0.6 | 8.0.0 | INCOMPATIBLE directo; alternativa soportada 7.1.2 |
| terser | 5.51.2 | 5.51.4 | Actualizacion dentro del rango de su padre |
| typescript-eslint parser/plugin/estree | 8.71.0 | 8.74.0 | Evaluar conjunto alineado para usar minimatch 11 oficial |
| jest | 29.7.0 | 30.5.2 | Evaluar para retirar rutas glob antiguas |
| ts-jest | 29.4.14 | 29.4.15 | Peers declarados admiten Jest 29/30, TS >=4.3 <7 |

No se promete que Jest 30 por si solo retire todos los glob vulnerables:
@jest/transform 30.5.2 usa babel-plugin-istanbul ^8.0.0; este declara
test-exclude ^7.0.1. test-exclude latest 8.0.0 declara glob ^13.0.6 y minimatch
^10.2.2. Auditar el grafo resuelto tras instalar; no imponer un major distinto
al consumidor sin prueba/decision explicita.

Otros latest consultados para evitar migraciones innecesarias: Nest CLI 12.0.15,
ESLint 10.16.0 y execa 10.2.1. No se incluyen automaticamente: ampliarian el
alcance y Nest CLI 12 incorpora TypeScript ~6.0.2. ESLint 10 sigue declarando
cross-spawn ^7.0.6: actualizar el padre no supone adopcion automatica de v8.

### Bloqueo demostrado de cross-spawn 8

[Release oficial v8](https://github.com/moxystudio/node-cross-spawn/releases/tag/v8.0.0):
Node >=22.13; exports nombrados, cambio de sync y retirada de privados.
La rama 7 sigue recibiendo correcciones de seguridad segun su mantenedor.

Codigo instalado comprobado:
- ESLint lib/cli.js importa cross-spawn por require y llama spawn.sync.
- execa 5.1.1 index.js, usado por Jest, llama crossSpawn._parse.
- v8 retira _parse y sustituye sync por spawnSync; un override global rompe
  esas llamadas. El proyecto admite Node >=22.0 <23, menor que el minimo v8.

No editar node_modules, no fabricar shim ni cambiar secretos para acomodarlo.
Propuesta de excepcion: usar 7.1.2 (ultima soportada de su rama, NO latest
general) mientras los consumidores no admitan 8. Si se exige exclusivamente
8.0.0, detener esa sustitucion y acordar migracion de consumidores; no afirmar
que el grafo puede quedar entero en latest con un simple cambio de version.

### Riesgo controlable de glob 15

[Release oficial v15](https://github.com/isaacs/node-glob/releases/tag/v15.0.0)
actualiza path-scurry a 4 y cambia el funcionamiento de streams/iteradores.
Nest CLI 11 usa glob.sync para copiar assets y exclude; este camino requiere
pruebas reales de copia, dotfiles, rutas Windows, ignore y modo watch.
El soporte de Node no prueba equivalencia de comportamiento ni memoria.

## Archivos que se tocaria

| Archivo | Cambio previsto |
| --- | --- |
| package.json | Overrides modernos, script de regresion si procede; engines solo con acuerdo explicito |
| package-lock.json | Resolucion reproducible y revisada, no edicion manual |
| apps/api/package.json | Jest/ts-jest y parser/plugin si se confirma migracion compatible |
| apps/web/package.json | Solo herramientas compartidas declaradas que deban alinearse; no React/Next por este trabajo |
| apps/api/jest.config.js | Solo ajustes exigidos por Jest 30; no suprimir tests |
| scripts/verify-minimatch-security.cjs | Versiones esperadas y regresiones de nuevas alertas |
| scripts/verify-glob-security.cjs | Contrato glob15, ignore/llaves y compatibilidad de rutas |
| scripts/verify-nest-assets.cjs | Verificar copia de assets contra candidato |
| scripts/verify-dependency-tree.cjs | Mantener gate de grafo sin invalid/peer conflicts |
| scripts/verify-cross-spawn-security.cjs (nuevo si necesario) | Regresion Windows acotada, comandos inocuos |
| scripts/verify-terser-security.cjs (nuevo si necesario) | includeSources:false sin filtrar sourcesContent |
| docs/informe y ESTADO_TRABAJO | Evidencia fechada y estado local/publicado/desplegado separado |

Si Jest exige adaptar tests, inventariar diferencias antes; mantener assertions
y cobertura. No modificar modulos de negocio para que pase una herramienta.
No llevar documentos/capturas/CRM ajenos al parche de seguridad.

## Tareas cerradas por criterio, no por promesa

### SEG-DIC-T1: Aislar y reconfirmar (preparacion)

Completada el 2026-12-05 20:17:03 +01:00: rama fix/security-20261205 y worktree
.worktrees/security-20261205, main/alertas reconfirmados, estado inicial limpio.
Los comandos previstos mas abajo quedan como procedimiento reproducible;
la creacion ya fue ejecutada. Sin node_modules ni archivos de entorno reales.

Reconfirmar main y avisos, crear worktree/rama nueva sin CRM ni .env; no usar
worktrees historicos sucios. Registrar versiones instaladas y Node/npm usados.
Verify: base SHA y git status limpio del worktree, manifiestos intactos en CRM.

Destino propuesto: .worktrees/security-20261205, rama fix/security-20261205.
Si ya existen, inspeccionar su estado: no sobrescribirlos ni usar force.
Comando previsto (NO ejecutado durante la preparacion):

```text
git worktree add -b fix/security-20261205 .worktrees/security-20261205 24c48f23b557e2754887e139878d1827f9c506f8
```

Copiar solo esta spec y el informe de seguridad necesarios para trazabilidad;
no copiar cambios del CRM ni .env ni node_modules compartidos por junction.
Las dependencias del worktree se instalan de forma independiente. Para build
o pruebas que necesiten configuracion, usar valores sinteticos/loopback en el
proceso; nunca credenciales o bases de produccion.

### SEG-DIC-T2: Parches y contratos inmediatos

Probar minimatch 11.0.10, terser 5.51.4 y cross-spawn 7.1.2 como excepcion
justificada; candidato cross-spawn8 no se instalara a ciegas. Usar npm normal
para rangos admitidos, overrides solo acotados ya justificados. Regresiones
de patrones/cache/escape, Windows y source maps. No npm audit fix --force.
Verify: avisos correspondientes ausentes y regresiones reproducibles pasan.

### SEG-DIC-T3: Glob15 y ruta legacy

Completada localmente, 2026-12-11 16:45:20 +01:00. Versiones actualizadas
durante la ejecucion por releases publicados desde el plan: glob15.0.3,
minimatch11.0.12, parser/plugin8.75.0. Jest30.5.2 y ts-jest29.4.15.
Archivos adicionales justificados: verify-coverage-glob.cjs (contrato real de
instrumentacion) y repair-t3-lock-layout.cjs (metadata/hoisting reproducible).
Ninguna modificacion de tests de negocio ni runtime directo de API/web.

Evaluar glob15 en Nest, parser/plugin 8.74 y Jest30/ts-jest actualizado para
eliminar rutas vulnerables antiguas mediante consumidores compatibles. No
sustituir glob7 por15 globalmente. Si queda un padre sin migracion compatible,
registrar el bloqueo real y resolverlo sin llamar terminado al parche.
Verify: grafo completo y tests/coverage/assets/watch sin regresiones; versiones
vulnerables restantes inventariadas, nunca descartadas para poner audit verde.

### SEG-DIC-T4: Validacion final

Completada el 2026-12-11 22:08:26 +01:00. Se corrigio unicamente el reloj de
e2e/menu-edge-states.spec.ts para que la fixture no dependa de la fecha real;
no se tocaron reglas ni assertions de negocio. Primera corrida E2E con dos
fallos de fecha; repeticion completa 81 passed/1 skipped. Ver informe T4.

npm ci independiente, npm ls --all, audit completo y --omit=dev, test:toolchain,
lint, suite API, builds API/web y E2E pertinente. Entorno aislado, datos sinteticos,
sin WSL/Docker ni produccion. Comparar recursos si cambia compilador/watch.
Verify: salidas reales, errores corregidos, diff minimo, sin secretos/CRM.
No reutilizar los 367 tests de la rama CRM para certificar main de seguridad.

Comandos de verificacion en el worktree (tras generar Prisma Client local si
el build lo necesita, sin migrar ni conectar ninguna BD de produccion):

```text
npm ci --include=dev
npm ls --all
npm audit --json
npm audit --omit=dev --json
npm run test:toolchain
npm run lint
npm run test -w @mordida/api -- --runInBand
npm run build -w @mordida/api
npm run build -w @mordida/web
npm run test:e2e
git diff --check
```

Registrar fecha/hora, versiones y exit code por comando. Mantener el numero
y significado de las pruebas; no reducirlas para aparentar aprobacion. Las
pruebas E2E existentes usan mocks: indicarlo y no llamarlas pagos reales.
Si una prueba depende de infraestructura ausente, declararla pendiente y
evaluar si bloquea la entrega. No etiquetar todo OK con un fallo sin resolver.

## Cierre y reversion

- [ ] Main/base y carpeta de trabajo registrados; CRM intacto.
- [ ] Cada aviso asociado a version/ruta corregida y prueba pertinente.
- [ ] Todas las excepciones de latest explicitas, sin incompatibilidades forzadas.
- [ ] Audit completo/runtime y grafo revisados sobre instalacion limpia.
- [ ] Regresiones, lint, tests y builds aprobados en rama de seguridad.
- [ ] Diff/staging sin CRM, archivos de entorno, capturas ajenas o secretos.
- [ ] Usuario autoriza publicacion; SHA y cierre de alertas documentados despues.
- [ ] Despliegue confirmado por usuario por separado, no inferido del push.

Antes de publicar, revertir un candidato significa descartar solo los cambios
propios de seguridad con revision explicita, nunca resetear el worktree CRM.
Despues de publicar, una reversion requeriria commit especifico/autorizacion;
volver a versiones vulnerables no es una solucion definitiva ni debe hacerse
automaticamente. No cambiar main ni Render como parte de esta preparacion.

### SEG-DIC-T5: Entrega autorizada

Revision final y lista exacta de versiones/excepciones. Commit/push solo con
autorizacion; confirmar cierre de alertas remoto despues, sin afirmar despliegue.
Usuario gestiona Render. CRM sigue pausado hasta cerrar seguridad y revalidar.

## Estado al cerrar esta preparacion

T1/T2/T3/T4 completadas en worktree aislado. T5 pendiente. Manifests/lock y
tests de seguridad modificados solo alli; codigo de negocio intacto. Se ha preparado un alcance realista;
no se garantiza compatibilidad, cero avisos futuros ni una entrega en latest
general de todos los transitivos. Fuentes/registro/audit se volveran a consultar
antes de instalar porque cambian con el tiempo.
