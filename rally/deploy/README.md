# Rally en el Acer

El proyecto Compose `rally-online` contiene la aplicación, PostgreSQL y un conector dedicado. El host del juego se lee de `hostname`. La base usa exclusivamente el socket compartido con el servicio. El directorio de instalación del Acer es `~/rally-online`. Mantener fuera del repositorio las claves, las credenciales del túnel y los volcados.

## Publicar una compilación

1. Compilar y validar el motor y sus recursos con `build-nationalities.py`. Usar la carpeta de fuentes de esa misma compilación. Revisar las licencias y la procedencia de los cambios antes de distribuir.
2. En `online/rally`, ejecutar `npm run check`, `npm test`, `node test/queue.ts` y la prueba de disco de abajo, una por vez. Usar siempre la base de ensayo.
3. Ejecutar `RALLY_HOSTNAME=<dominio-existente> python3 deploy/package.py /ruta/al/arbol-del-motor-compilado`. Revisar la lista del archivo con `tar -tzf runtime/rally-VERSION.tar.gz`. El empaquetador incluye el motor, fuentes, licencias y servidor con una lista explícita. El servidor expone solo los archivos de `app/play` y `app/public`. La versión se consulta al pulsar Play. Un cambio recarga la portada y conserva el almacenamiento del navegador en el mismo origen.
4. Enviar el paquete al Acer por la red privada. En `~/rally-online`, extraerlo en un directorio nuevo `releases/VERSION` con el identificador de 16 caracteres del nombre. Mantener el archivo `tunnel.json` específico de Rally en la raíz privada. Para la primera instalación se necesita un túnel localmente administrado llamado `rally-online` y un CNAME con proxy al UUID de ese túnel en la misma cuenta.
5. Ejecutar `bash backup.sh` antes de actualizar y `bash releases/VERSION/install.sh VERSION`. La inicialización SQL se ejecuta solo sobre volúmenes vacíos. Para cambios de esquema posteriores, preparar una migración compatible y probarla en una copia antes de cambiar la imagen.
6. Comprobar por HTTPS `/healthz`, `/release.json`, `/api/week`, `/play/` y el arranque en Chrome. Verificar que el dominio de juego conserva COOP y COEP. Para volver a una versión compatible ejecutar su instalador con el identificador anterior. Conservar los volúmenes al cambiar de versión.

## Prueba del disco

En una terminal local desde rally/ con el clúster de desarrollo activo:

```sh
RALLY_LAUNCH_TEST=1 RALLY_PORT=8397 node server.ts
```

Desde otra terminal, ejecutar `node test/disc.mjs /ruta/al/disco.iso`. Usa un perfil efímero y la base de pruebas. Verifica la importación, el segundo arranque, la persistencia del perfil y del almacenamiento OPFS al simular un cambio de versión. La prueba con la entrega empaquetada usa `RALLY_QA_URL=http://127.0.0.1:8398/play/` y un servidor de ensayo en ese puerto.

## Operación

En el Acer, entrar a `~/rally-online/active` y ejecutar `docker compose ps`. La tarea del usuario invoca `~/rally-online/backup.sh` diariamente y guarda los archivos de PostgreSQL en `~/rally-online/backups` con retención de 14 días. Estos respaldos viven en el mismo SSD. Las partidas y la instalación viven en el navegador del piloto. Al cambiar el origen HTTPS se necesita otra importación local.

Para retirar la URL temporal tras la transición, verificar primero los nombres y la etiqueta `rally.preview=1` de los contenedores `rally-online-preview-tunnel` y `rally-online-preview-web`. Detener solo esos dos contenedores. El dominio de la vista previa cambia si se vuelve a crear el túnel temporal.


## Runbook local para Pop!_OS · actualización reversible de la aplicación

Objetivo: preparar una actualización de la aplicación Rally en el Acer sin tocar el sistema operativo, el kernel, el servidor real ni los secretos.

1. Antes de cambiar nada, anotar la versión actual de la aplicación Rally, el estado de `rally-online` y el identificador del despliegue activo en una copia local del cuaderno de operaciones. No programar una actualización de Pop!_OS ni del kernel.
2. Verificar que existen respaldos recientes y verificables de PostgreSQL con restauración comprobada, y que la ruta de despliegue contiene una versión conocida y arrancable.
3. Confirmar que el paquete de Rally que se va a usar es el mismo que ya pasó las comprobaciones locales; no reconstruir ni redescargar recursos del usuario.
4. Preparar la actualización de la aplicación en ventana de mantenimiento, pero no aplicarla todavía. Mantener a mano el instalador de la versión previa del juego y el último paquete validado para rollback.
5. Ejecutar solo la actualización de la aplicación con el método habitual de Rally. Si el arranque o la red fallan, restaurar la versión anterior de la aplicación antes de tocar el sistema operativo.
6. Tras reiniciar el servicio, comprobar únicamente que `rally-online` conserva el proyecto Compose `rally-online`, sus volúmenes de datos y socket, el dominio y los secretos existentes.
7. Si la actualización deja de ser válida para el servicio, revertir al paquete anterior del juego con el mecanismo local acordado. No cambiar DNS, túneles, Cloudflare ni la versión del sistema operativo.

Esta guía es solo preparatoria. No realiza cambios por sí misma y no sustituye el procedimiento operativo del Acer.

## Release desde el fork

La rama de preparación usa un único árbol Git que contiene el motor integrado y las fuentes web.
En un checkout limpio, con el devkit existente en el directorio padre, ejecutar
`python3 rally/build-nationalities.py`. Usar exclusivamente la ruta de fuente que imprime
el script para empaquetar. Preparar `rally/runtime/`, comprobar las pruebas del README
y ejecutar el empaquetador con RALLY_HOSTNAME igual al dominio en uso.

Puertas obligatorias antes de transferir: build real en checkout limpio, pruebas en base de ensayo,
inspección del artefacto y su fuente correspondiente, prueba de arranque/importación/persistencia,
identificación de la versión activa y respaldo de PostgreSQL restaurado y comprobado en entorno aislado.
No actualizar el sistema operativo, kernel, túnel ni el proyecto Compose; no borrar volúmenes.
No aplicar migraciones incompatibles. Mantener la versión anterior y su paquete hasta completar QA.
