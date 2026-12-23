# Ambiente de prueba aislado

El staging vive en `https://test.copaleyendas.com.ar` y no comparte base de datos, archivos ni procesos con producción.

## Aislamiento

| Recurso | Producción | Prueba |
| --- | --- | --- |
| Dominio | `copaleyendas.com.ar` | `test.copaleyendas.com.ar` |
| Aplicación | `/var/www/copa-leyendas` | `/var/www/copa-leyendas-test` |
| Servicio | `copa-leyendas-backend` | `copa-leyendas-test-backend` |
| Puerto backend | `3000` | `3001` |
| Base | `copa_leyendas` | `copa_leyendas_test` |
| Usuario PostgreSQL | `copa_leyendas` | `copa_leyendas_test` |
| Rama | `main` (despliegue manual) | `main` (despliegue automático) |

WhatsApp, Resend, Google Drive y Web Push deben quedar vacíos inicialmente. Sólo se habilitan con credenciales exclusivas de prueba.

## 1. DNS

Crear un registro `A`:

```text
test.copaleyendas.com.ar -> IP del Droplet
```

Esperar a que resuelva antes de solicitar el certificado.

## 2. Bootstrap único en el servidor

Usar una contraseña nueva y exclusiva para la base de prueba:

```bash
cd /root
git clone --branch main git@github.com:fvozzi/copaLeyendas.git copa-leyendas-bootstrap
cd /root/copa-leyendas-bootstrap

APP_NAME=copa-leyendas-test \
APP_USER=copa-leyendas-test \
APP_GROUP=copa-leyendas-test \
APP_DIR=/var/www/copa-leyendas-test \
REPO_SSH=git@github.com:fvozzi/copaLeyendas.git \
BRANCH=main \
APP_DOMAIN=test.copaleyendas.com.ar \
ROOT_DOMAIN=_ \
API_PORT=3001 \
DB_NAME=copa_leyendas_test \
DB_USER=copa_leyendas_test \
DB_PASSWORD='REEMPLAZAR_POR_UN_SECRETO_NUEVO' \
NOINDEX=true \
ENABLE_CERTBOT=true \
./deploy/server/bootstrap.sh
```

`ROOT_DOMAIN=_` es importante: evita que la configuración de prueba capture los dominios de producción.

## 3. Variables exclusivas

Editar `/var/www/copa-leyendas-test/shared/backend/.env`:

```env
PORT=3001
JWT_SECRET=REEMPLAZAR_POR_OTRO_SECRETO_NUEVO
JWT_EXPIRES_IN=7d
PUBLIC_SITE_URL=https://test.copaleyendas.com.ar
DB_HOST=localhost
DB_PORT=5432
DB_NAME=copa_leyendas_test
DB_USER=copa_leyendas_test
DB_PASSWORD=LA_MISMA_DEL_BOOTSTRAP
DB_SYNCHRONIZE=false
DB_LOGGING=false
SEED_ADMIN_EMAIL=admin-test@copaleyendas.local
SEED_ADMIN_PASSWORD=REEMPLAZAR_POR_UNA_CLAVE_DE_PRUEBA
SEED_ADMIN_NAME=Dirección Copa Leyendas - Prueba
PAYMENT_PROOF_STORAGE_DIR=/var/www/copa-leyendas-test/shared/payment-proofs
MATCH_RESULT_PHOTO_STORAGE_DIR=/var/www/copa-leyendas-test/shared/match-results
COMMUNITY_COURT_PHOTO_STORAGE_DIR=/var/www/copa-leyendas-test/shared/community-courts
AGENDA_MEDIA_STORAGE_DIR=/var/www/copa-leyendas-test/shared/agenda
BACKUP_STORAGE_DIR=/var/www/copa-leyendas-test/shared/backups
RESEND_API_KEY=
GOOGLE_DRIVE_ROOT_FOLDER_ID=
GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON=
WEB_PUSH_PUBLIC_KEY=
WEB_PUSH_PRIVATE_KEY=
WHATSAPP_GRAPH_API_VERSION=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
```

Editar `/var/www/copa-leyendas-test/shared/frontend/.env`:

```env
VITE_API_URL=/api
VITE_APP_ENVIRONMENT=staging
```

El build de GitHub ya fija estas dos variables; el archivo se conserva como documentación operativa.

## 4. Primer deploy y usuario

El workflow `Deploy staging` se ejecuta con cada push a `main` y también puede iniciarse manualmente desde GitHub Actions. Después del primer deploy:

```bash
cd /var/www/copa-leyendas-test/app
sudo -u copa-leyendas-test npm --prefix backend run seed
systemctl status copa-leyendas-test-backend --no-pager
```

La aplicación muestra una franja permanente **Sitio de prueba** para evitar confundirla con producción.

## 5. Flujo normal

Los pushes a `main` despliegan automáticamente solamente el ambiente de prueba. Una vez validado:

1. abrir **GitHub > Actions > Deploy production**;
2. elegir **Run workflow** sobre la rama `main`;
3. conservar los datos ficticios únicamente en staging.

## Limpieza del borrador creado en producción

En producción, ir a **Torneos**, localizar el torneo en estado **Borrador** y usar **Eliminar**. La confirmación muestra que se borrarán categorías, zonas, partidos, habilitaciones, inscripciones, pagos, asignaciones y fotos de resultados. Los jugadores preexistentes y los utilizados en otras ediciones se conservan.

Antes de confirmar, crear un backup desde **Backups**. No borrar registros directamente con SQL: el flujo de la aplicación realiza la limpieza transaccional y elimina los archivos asociados.
