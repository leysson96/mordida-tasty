# PostgreSQL de pruebas sin WSL ni Docker

Documentado: 2026-11-28 11:39:21 +01:00 (Europe/Madrid).
Ultima actualizacion: 2026-12-02 10:57:39 +01:00 (Europe/Madrid).
Verificacion de arranque/migraciones/cierre: 2026-11-28 11:33:10 a 11:39:21
+01:00 (Europe/Madrid). Preparacion de binarios en la sesion anterior del 27;
hora exacta de finalizacion de descarga no registrada.
Base: 24c48f2 con cambios locales de preparacion CRM. Sin commit/push.

## Prueba CRM agregada el 2 de diciembre

Verificacion: 2026-12-02 10:24:41 a 10:57:39 +01:00 (Europe/Madrid).
El modo opcional --crm ejecuta la comparacion SQL sobre una base temporal
recien creada despues de las migraciones. Requiere build API actualizado.

```powershell
npm.cmd run build -w @mordida/api
node scripts/verify-postgres-native.mjs --crm
```

El runner pasa exclusivamente la URL efimera y su data_directory; el evaluador
los verifica antes de escribir. Pool Prisma limitado a 2 conexiones. Datos
sinteticos, sin .env ni produccion. Guardado solo de metricas en tmp, sin
contactos reales. Tras la prueba elimina la BD y detiene PostgreSQL como antes.
146 comparaciones y dos volumenes (1000/10000 invitados, 10 muestras por volumen)
aprobados. Esto no sustituye migraciones/backfill de la futura solucion final.
Ver [evidencia y limites](./VERIFICACION_T7_CRM.md).

## Solucion instalada localmente

PostgreSQL 16.16 nativo Windows x64, ZIP EDB 16.16-2. Se mantiene la rama
16 que figura en docker-compose.yml como referencia local, sin utilizar Docker.
No se ha comprobado la version exacta de PostgreSQL en Render ni se cambia.

La descarga oficial fue 378075555 bytes (~361 MiB); se verifico SHA-256:
`add1de261b150e6923266abee293f05050795e73f5356158aee4221a2170c073`.
Se extraen solo bin/lib/share. Se elimina el ZIP y su directorio temporal.
Runtime conservado: **124 MiB**, en tmp/postgres-native/16.16-2, excluido de Git.
No se registra servicio, no se modifica PATH ni el inicio automatico de Windows.
No se instalan pgAdmin, WSL, Docker ni nuevas dependencias npm.

## Como se utiliza

Desde la raiz del repositorio, con los binarios ya disponibles:

```powershell
node scripts/verify-postgres-native.mjs
```

El script crea un cluster nuevo, arranca, comprueba autenticacion, aplica las
15 migraciones EXISTENTES al cluster temporal, verifica que Order esta vacia,
apaga y elimina exclusivamente su directorio de pruebas. No inicia la API,
no crea ventas ni prueba todavia la optimizacion CRM.

Solo para preparar los binarios en otro entorno Windows, con descarga aprobada:

```powershell
node scripts/prepare-postgres-native.mjs --download
```

No repetir la descarga si ya estan preparados: el script se niega a sobrescribir
el runtime existente. Comprueba al menos 1 GiB de espacio temporal para preparar;
el espacio persistente medido es menor. Binarios descargados, no instalados como
un servicio del sistema.

## Aislamiento y consumo

- Host fijo 127.0.0.1, puerto libre temporal y base mordida_crm_fixture.
- Usuario y clave aleatoria exclusivos; autenticacion SCRAM-SHA-256. Se prueba
  tambien que una clave incorrecta falla. No usar trust.
- Elimina variables PG* heredadas y establece solo las de la prueba para evitar
  servicios/opciones libpq ajenos. DATABASE_URL y DIRECT_URL se reemplazan solo
  en el proceso hijo; no se editan archivos .env ni se leen credenciales del usuario.
- Prisma ejecutado directamente con schema conocido y cwd temporal. No usa el
  wrapper que carga el .env del proyecto ni se conecta a produccion.
- shared_buffers 32MB, max_connections 10, work_mem 2MB, maintenance_work_mem
  16MB. **No son un limite global ni una medicion de RAM total del servidor.**
- Cluster vacio tras migraciones: 49 MiB medidos antes de eliminarlo. No es una
  estimacion para 10000 pedidos. El consumo con fixtures CRM queda por medir.
- Finalmente usa pg_ctl stop sobre su propio directorio. Antes de rm recursivo
  comprueba rutas canonicas contenidas en la raiz temporal prevista. Si el
  apagado falla, conserva los archivos y devuelve error; no mata otros postgres.
- Al terminar las pruebas no quedaron procesos postgres ni servicios PostgreSQL
  detectados, y tmp/postgres-native-tests quedo vacio. El runtime no consume CPU
  como servidor cuando no hay un proceso iniciado.

## Resultados y fallos previos registrados

1. Primer intento en sandbox: error 87 al crear token restringido; no aprobado.
2. Primer intento fuera del sandbox: timeout al iniciar mediante pg_ctl con
   pipes capturados. Se completo limpieza; no se presenta como prueba exitosa.
3. Se ejecuto pg_ctl start sin pipes de captura (log en archivo) para que el
   proceso separado no mantenga la captura de Node abierta en Windows.
4. Dos ciclos posteriores completos: exit 0, PostgreSQL 16.16, autenticacion
   incorrecta rechazada, 15 migraciones aplicadas, Order=0, apagado y limpieza.
   Puertos efimeros observados: 56629 y 51907, no direcciones permanentes.
5. node --check de ambos scripts y formato Prettier: correctos.

Se necesitan permisos de ejecucion fuera del sandbox de Codex para iniciar el
proceso en este equipo; eso no significa instalar un servicio ni cambiar UAC.
No se certifica que el mismo comando pase dentro de cualquier sandbox.

## Limites y siguiente trabajo

Se elimina el bloqueo de disponer de PostgreSQL real sin WSL/Docker. Faltan
fixtures y paridad de la consulta CRM, pruebas de volumen, locales/collations y
mediciones. Esta base usa UTF8/locale C; no se presupone que su orden textual
equivale al de Render o al locale es usado por Node. Debe probarse explicitamente.
No se modificaron archivos de migracion ni la consulta productiva del CRM.

Fuentes oficiales consultadas el 27:
- https://www.postgresql.org/download/windows/
- https://www.enterprisedb.com/download-postgresql-binaries
- https://get.enterprisedb.com/postgresql/postgresql-16.16-2-windows-x64-binaries.zip.sha256
- https://www.postgresql.org/docs/16/app-initdb.html
- https://www.postgresql.org/docs/16/app-pg-ctl.html
