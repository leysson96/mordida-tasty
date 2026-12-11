# Auditoria de dependencias: 4 de diciembre

Documentado: 2026-12-04 10:53:31 +01:00 (Europe/Madrid).
Nota editorial: 2026-12-11 22:11:36 +01:00. Se aclara la ubicacion del checkpoint
CRM; no se reejecutan ni actualizan los resultados historicos de esta auditoria.
Auditoria realizada: 2026-12-04 10:50:11 a 10:53:31 +01:00 (Europe/Madrid).
Base local y main remoto confirmado por API GitHub: 24c48f23b557e2754887e139878d1827f9c506f8.
Rama local: fix/search-brand-identity, con CRM pendiente y otros cambios ajenos.
Estado: AUDITADO, NO CORREGIDO. Solo documentacion modificada en esta tarea.
Sin instalacion, cambio de dependencias, commit, push ni despliegue.

## Resultado y prioridad

GitHub API autenticada devuelve HTTP 200: exactamente dos alertas Dependabot
abiertas, #48 y #49, ambas desarrollo/transitivas en package-lock.json. No se
descartaron ni modificaron alertas. Las credenciales de Git se usaron en memoria
solo contra api.github.com y nunca se imprimieron ni guardaron en documentos.

| Prioridad | Paquete y version local | Avisos | Exposicion observada | Candidato compatible a verificar |
| --- | --- | --- | --- | --- |
| 1 | cross-spawn 7.0.6 | Critico + alto, adicionales en npm | ESLint y Jest/execa, herramientas Windows | 7.1.2 |
| 2 | minimatch 11.0.4 | #48 alto; otros dos moderados en npm | typescript-estree, via parser de ESLint | 11.0.10 |
| 3 | glob 14.0.5 | #49 moderado | Nest CLI | 14.0.7 |
| 4 | terser 5.51.2 | Moderado adicional en npm | webpack/terser-webpack-plugin, Nest CLI | 5.51.4 |

Todas esas rutas constan como dev:true en el lockfile. No se identifico una
importacion directa de estos paquetes desde logica de ventas de la aplicacion.
Esto NO demuestra ausencia de exposicion a traves de herramientas de build,
entradas de repositorios o artefactos generados.

### Avisos confirmados en GitHub del repositorio

- [#48](https://github.com/leysson96/mordida-tasty/security/dependabot/48):
  [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
  CVE-2026-140008. Compilacion cuadratica de patrones wildcard largos;
  rango 11.0.0..11.0.6, primer parche 11.0.7. No basta elegir 11.0.7 para cerrar
  todos los avisos npm adicionales; candidato 11.0.10, ultimo publicado actual.
- [#49](https://github.com/leysson96/mordida-tasty/security/dependabot/49):
  [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c),
  CVE-2026-137196. Limite insuficiente de expansion en patrones ignore;
  rango >=13.0.5 <=14.0.5, primer parche 14.0.6; candidato 14.0.7.

### Avisos adicionales detectados por npm

- cross-spawn: [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
  CVE-2026-137199, critico; [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh),
  CVE-2026-137198, alto. En Windows, entradas manipuladas al invocar batch/cmd
  pueden alterar argumentos o ejecutar comandos. Primer parche de linea 7:
  7.1.0; ultimo de esa linea consultado 7.1.2. No se ejecuto ningun exploit.
- minimatch: [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)
  (escape de literales, >=7.4.0 <=11.0.7) y
  [GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75)
  (retencion de expansiones en cache, >=11.0.3 <=11.0.7), ambos moderados.
- terser: [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44),
  CVE-2026-140012, moderado. Puede conservar sourcesContent de un source map
  de entrada pese a includeSources:false. >=5.0.0 <5.51.3; parche 5.51.3.
  No se ha demostrado publicacion de un source map sensible de este proyecto.

Son SIETE avisos raiz repartidos entre CUATRO paquetes, no 22 fallos distintos
de la web. npm propaga la gravedad a consumidores: 22 nodos vulnerables,
14 critical, 2 high y 6 moderate. Las dos alertas del repo no representan todo
el resultado del registro npm consultado. No se ha determinado por que GitHub
aun no muestra el resto; no atribuirlo a un fallo o retraso concreto sin evidencia.

## Evidencia reproducible

- GET GitHub /repos/leysson96/mordida-tasty/commits/main: HTTP 200, SHA arriba.
- GET /repos/leysson96/mordida-tasty/dependabot/alerts?state=open&per_page=100:
  HTTP 200, #49 glob 14.0.5 y #48 minimatch 11.0.4; lista de dos elementos.
- npm audit --json: exit 1, total 22 (propagacion incluida).
- npm audit --json --omit=dev: exit 0, info/low/moderate/high/critical = 0.
- npm ls glob minimatch --all: exit 0; grafo resuelto, sin invalid detectado.
- npm ls cross-spawn terser --all: exit 0.
- Git diff de manifests/lockfile: vacio; CRM no ha cambiado dependencias.
- Fuentes: API GitHub autenticada, avisos oficiales enlazados y registro npm
  https://registry.npmjs.org/{glob,minimatch,cross-spawn,terser} consultados hoy.

Auditoria de npm es sobre el lock/grafo local, no una inspeccion del contenedor
Render. Cero avisos runtime NO significa web blindada ni descarta vulnerabilidades
no publicadas, paquetes embebidos o problemas de configuracion. No hay evidencia
recogida de intrusion, robo de datos o caida actual de Render.

## Por que aparecen y por que siguen instaladas

Se publicaron/actualizaron avisos despues del ultimo cierre de seguridad.
Un resultado limpio anterior no garantiza que esas versiones sigan libres de
avisos futuros. Los overrides actuales fijan minimatch 11.0.4 para consumidores
10.x y glob 14.0.5 para el glob 13.0.6 de Nest, por lo que npm no adopta por si
solo los nuevos parches en esas rutas. No son versiones introducidas por CRM.

Rutas comprobadas:

```text
@typescript-eslint/parser 8.71.0 -> typescript-estree 8.71.0 -> minimatch 11.0.4 (override)
@nestjs/cli 11.0.24 -> glob 14.0.5 (override) -> minimatch 11.0.9
eslint 9.39.5 -> cross-spawn 7.0.6
jest 29.7.0 -> jest-changed-files -> execa 5.1.1 -> cross-spawn 7.0.6
@nestjs/cli -> webpack 5.106.2 -> terser-webpack-plugin 5.6.1 -> terser 5.51.2
```

Glob tambien contiene minimatch 11.0.9, pero esa copia NO cae en los rangos
actuales; la copia 11.0.4 de typescript-estree es la afectada. Las lineas
legacy glob 7.2.3/minimatch 3.1.5 de Jest no caen en estos avisos; no eliminarlas
ni sustituirlas globalmente durante este parche.

## Correccion propuesta, no ejecutada

1. Abrir worktree/rama de seguridad desde main confirmado, sin copiar CRM,
   archivos de entorno ni capturas. Dejar intacto el worktree actual.
2. cross-spawn -> 7.1.2 y terser -> 5.51.4 con actualizacion dirigida del lock:
   sus rangos padres ^7.0.6/^7.0.3 y ^5.31.1 ya lo permiten. Preferir resolucion
   normal, sin nuevos overrides innecesarios.
3. Ajustar los overrides existentes de minimatch a 11.0.10 y glob a 14.0.7,
   solo las rutas actuales. Conservar API legacy de Jest. Revisar grafo completo.
4. Actualizar assertions de versiones en scripts de seguridad; agregar pruebas
   de regresion dirigidas y acotadas (sin comandos maliciosos reales): escaping
   Windows, patrones/ignore y source maps. npm ci limpio, npm ls, audit completo
   y prod, test:toolchain, lint, tests API, builds y regresion E2E pertinente.
5. Revisar diff/staging solo seguridad; pedir autorizacion de commit/push segun
   instruccion vigente. Un push no demuestra despliegue ni cierre de alertas:
   confirmar GitHub despues; Render lo gestiona el usuario.

Ultimos majors generales consultados: glob 15.0.0 y cross-spawn 8.0.0.
No se proponen automaticamente: son saltos mayores; cross-spawn 8 exige
Node >=22.13 mientras el proyecto declara >=22.0 <23. El runtime local 22.19
cumple, pero eso no certifica todos los runtimes admitidos. Los candidatos de
la tabla son los mas recientes de sus lineas compatibles, pendientes de pruebas.
minimatch 11.0.10 y terser 5.51.4 coinciden con latest del registro.

## Entorno y CRM

El checkpoint CRM_PAUSA_2026-12-04.md con tres bloques pendientes se conserva
en el workspace original, separado de este parche de seguridad.
El archivo .env no se leyo ni se modifico: git ls-files no lo lista y
git check-ignore confirma que esta ignorado actualmente. No se subira al commit.
No se hizo escaneo historico de secretos ni auditoria de todas las variables.
