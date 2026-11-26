# Revision de Dependabot 46

Documentado originalmente: 2026-11-20 21:25:14 +01:00 (Europe/Madrid).
Ultima actualizacion documental: 2026-11-26 10:39:10 +01:00 (Europe/Madrid).
Revision inicial: 2026-11-20 21:22:31 a 21:25:14 +01:00 (Europe/Madrid).
Implementacion y pruebas iniciales: 2026-11-20 desde 21:31:23 hasta la
interrupcion posterior a 21:42:19 +01:00; hora final no registrada.
Reverificacion: 2026-11-26 10:30:26 a 10:33:21 +01:00 (Europe/Madrid).
Base: 1e08b7c, publicado en main; worktree con artefactos ajenos previos.
Estado en esta edicion: correccion probada; usuario autoriza commit/push.
No se repiten pruebas por esta edicion. Confirmar SHA y alerta remotos despues
de publicar; no afirmar despliegue Render ni cierre de Dependabot por anticipado.

## Correccion vigente

- Effect 3.21.0 -> 3.22.5 mediante override limitado a >=3 <4. Es la version
  de la rama compatible indicada por npm prev tanto el 20 como el 26.
- La ultima global era 4.1.5 el 20 y es 4.1.6 el 26. No se impone esa version
  mayor: @hookform/resolvers declara peer ^3.10.3 y Prisma config fija 3.21.0.
  Se justifica la resolucion selectiva con pruebas reales de ambos consumidores.
- No se migra Prisma, React o TypeScript, ni se instala otra libreria.
- El diff del lock modifica exclusivamente node_modules/effect. Sus dos
  dependencias conservan los rangos anteriores; Sharp Linux queda intacto.
- Integridad: sha512-AdIU4llI19BzhJ4xUBZix7kS8oiYSlCsJ61j3UM3UyJw9ecDrsrrweDFm/Ku1nHbJWMLoynK+1Me4it3Zkmjpw==.
- Se agrega [verify-effect-security.cjs](../scripts/verify-effect-security.cjs)
  a test:toolchain. Comprueba version resuelta por consumidor, semantica del
  esquema, entrada adversaria, defineConfig de Prisma y resolver de formularios.

## Evidencia del 20 de noviembre

- Baseline 3.21.0, entrada sintetica de 5000 dos puntos: proceso hijo supera
  5 segundos y se termina. No se ejecuto en el servidor ni con datos reales.
- Candidato 3.22.5: acepta/rechaza casos legitimos, Schema.is y decodeUnknownSync
  rechazan el caso adversario dentro del presupuesto. Tiempo redondeado: 0 ms.
  Es un ensayo acotado, no una garantia de rendimiento para cualquier entrada.
- Prisma generate: cliente 6.19.3 generado con DATABASE_URL/DIRECT_URL ficticias
  de loopback; no se ejecutaron migraciones ni consultas de datos.
- npm ci --ignore-scripts en copia temporal nueva: 872 paquetes, exit 0;
  npm ls completo y el test Effect pasan tambien en esa copia. No se ejecutan
  hooks en esa instalacion ni se certifica Linux/Render por esta prueba Windows.
- Lint, 303 tests API y build API aprobados.
- E2E seleccionados de imagenes, sondeo, promociones y smoke: 40 aprobados en
  escritorio/movil (1.2 minutos), con API/pagos simulados. Los 404 de recursos
  ficticios conocidos no se presentan como una consola libre de errores.
- Audit completo/runtime: 0, exit 0, consulta 21:40:12 a 21:40:15 +01:00.
- El resultado final del build web quedo sin recuperar al interrumpirse la
  sesion; no se cuenta como aprobado entonces. Se repite el 26.

## Evidencia del 26 de noviembre

- npm dist-tags: latest 4.1.6, prev 3.22.5. Sin nueva actualizacion de codigo.
- npm run test:toolchain: exit 0; npm ls --all coherente; contratos Effect,
  Prisma config y formularios aprobados. Version efectiva 3.22.5 en ambos.
- npm run build: API y web aprobados.
- npm run lint: API y web aprobados.
- Suite API: 33 suites, 303 tests aprobados. El log de compresion invalida
  corresponde a una prueba negativa, no a una incidencia de produccion.
- Audit completo: 0, exit 0, confirmado antes de 10:30:59 +01:00.
- Audit runtime: 0, exit 0, confirmado a 10:32:59 +01:00.
- No se repiten las 40 E2E ni npm ci hoy; conservan su fecha del dia 20.
- git diff --check: sin errores. Ningun cambio bajo apps ni en migraciones.

La alerta 46 no se declara cerrada en GitHub: falta publicacion autorizada y
reevaluacion remota. La correccion local no necesita nuevas variables ni
cambios de BD. El rollback del override/lock reintroduciria la version afectada;
no es una solucion de seguridad. Render no se ha modificado.

## Diagnostico historico previo a la correccion

Las secciones siguientes corresponden a la revision inicial del 20; sus
recomendaciones pendientes quedan sustituidas por la implementacion anterior.

## Publicacion completada

Se comprobo que habia un solo commit pendiente y main no tenia cambios
divergentes. git push origin HEAD:main termino con codigo 0.
git ls-remote confirmo main en 1e08b7c30b40b41620e5c8f23cca84978a997572.
No se toco Render. El usuario despliega ese SHA; un reinicio del servicio
anterior no incorpora por si solo el commit nuevo.

## Alerta consultada por API autenticada de GitHub

- Numero 46, estado open, severidad high en la respuesta del repositorio.
- GHSA-7589-6fvf-x4pw / CVE-2026-121707, effect 3.21.0, transitiva runtime.
- Creada: 2026-11-20T01:28:45Z. La API del aviso indica publicacion
  2026-11-19T20:51:01Z, posterior a nuestra auditoria del 19 por la manana.
- La pagina del mantenedor muestra otra fecha/severidad (4 noviembre,
  moderate). Se conserva la discrepancia; no se rebaja la alerta high del repo.
- Afecta <=3.22.0, parche oficial 3.22.1.
- El fallo puede bloquear el event loop al validar entradas no confiables con
  Schema.TemplateLiteral y varios segmentos String ambiguos. No implica que
  cualquier uso de Effect active el fallo ni demuestra un incidente del sitio.

## Ruta y compatibilidad preliminar

npm ls effect --all confirma 3.21.0 mediante:
1. prisma 6.19.3 -> @prisma/config 6.19.3 -> effect 3.21.0 (version exacta).
2. @hookform/resolvers 5.9.1 -> peer opcional effect ^3.10.3.

El parche 3.22.1 admite el rango peer de resolvers, pero Prisma fija 3.21.0;
no basta ejecutar una actualizacion y asumir que cambia esa ruta. Debe
evaluarse actualizacion compatible del consumidor o resolucion selectiva,
probando configuracion/generacion Prisma y formularios, sin migrar datos.
npm view confirma version 3.22.1 y dependencias fast-check ^3.23.1 y
@standard-schema/spec ^1.0.0. No se declaran requisitos engines en la respuesta.

La busqueda en apps/scripts no encontro uso directo de Effect ni
Schema.TemplateLiteral. No equivale a una auditoria exhaustiva de todas las
rutas transitivas ni descarta el riesgo. No se ejecuto una carga adversaria
en produccion, ni se accedio a datos de clientes.

## Recomendacion

Aplicar y verificar el parche compatible como tarea separada antes del CRM:
repro acotado en proceso hijo, contrato del esquema, npm ls completo y audit,
Prisma generate sin migracion/BD real, lint/tests/builds y E2E de formularios.
No forzar downgrade, cambiar toda la version de Prisma ni cerrar manualmente
la alerta. Requiere implementacion y pruebas: este informe no es una correccion.

## Fuentes

- https://github.com/leysson96/mordida-tasty/security/dependabot/46
- https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw
- https://github.com/Effect-TS/effect/releases/tag/effect@3.22.1
