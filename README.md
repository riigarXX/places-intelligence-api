# Places Intelligence API

API REST que, a partir de unas coordenadas, una calle o una zona, devuelve los **negocios cercanos** con lo que normalmente se necesita de cada uno: distancia, dirección, teléfono, email, página web y número de empleados cuando es un dato público.

La fuente recomendada es [Overture Maps](https://overturemaps.org/): datos abiertos que se descargan una vez y se consultan en local, sin claves ni límites de uso. También puede usar [OpenStreetMap](https://www.openstreetmap.org/), [Geoapify](https://www.geoapify.com/) o Google Places.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020.19-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![OpenAPI](https://img.shields.io/badge/OpenAPI-3.1-6BA539?logo=openapiinitiative&logoColor=white)

## Estructura del repositorio

- **Raíz**: la API (servidor).
- **[`client/`](client/README.md)**: Prospect Radar, la aplicación web que la usa. Tiene su propio `package.json`; arranca primero la API y después, dentro de `client/`, `npm install` y `npm run dev`. Para publicarla sin exponer la clave de la API, ver [su despliegue en Render](client/README.md#despliegue-en-render).

## Contenido

- [Características](#características)
- [Inicio rápido](#inicio-rápido)
- [Despliegue en Render](#despliegue-en-render)
- [Proveedores de datos](#proveedores-de-datos)
- [Configuración](#configuración)
- [Uso de la API](#uso-de-la-api)
- [Errores](#errores)
- [Arquitectura](#arquitectura)
- [Desarrollo](#desarrollo)
- [Solución de problemas](#solución-de-problemas)
- [Limitaciones](#limitaciones)
- [Atribución de datos](#atribución-de-datos)

## Características

### Búsqueda

- Por **coordenadas** (`lat` y `lng`) o por texto libre (`address`): una dirección, una calle o una zona. El texto se geocodifica con Nominatim y la respuesta indica qué lugar se ha interpretado.
- **Radio** configurable de 1 a 5.000 metros (500 por defecto).
- Filtro por **categoría**, con 19 categorías (restaurantes, farmacias, bancos, alojamiento, talleres, etc.).
- Filtro por **presencia de página web** (`hasWebsite=true` o `false`), útil para localizar negocios sin web publicada.
- **Límite** de resultados de 1 a 50 (20 por defecto).
- Resultados **ordenados por distancia**. Los filtros y la ordenación se aplican antes del límite.

### Clientes potenciales

`/api/v1/leads` ordena los negocios de una zona según su interés como **clientes de páginas web y presencia digital**, con una puntuación de 0 a 100 y los motivos de cada una. Ver [cómo se puntúa](#get-apiv1leads).

### Empresas de toda España

`/api/v1/national` devuelve hasta 300 empresas del país que tienen **todos los datos de contacto**: dirección completa, teléfono, email, web propia y redes sociales. Añade la provincia y los [servicios de ciberseguridad que delata su DNS](#ciberseguridad). La misma lista se puede limitar a una zona: el rectángulo visible de un mapa, o un radio alrededor de unas coordenadas o una dirección. Ver [el endpoint](#get-apiv1national).

### Datos de cada negocio

| Campo | Contenido |
|---|---|
| `name`, `category` | Nombre y categoría. |
| `address`, `distanceMeters` | Dirección y distancia al punto de búsqueda. |
| `coordinates` | Posición (`lat`, `lng`), para situarlo en un mapa. |
| `phone`, `email` | Contacto. |
| `website` | URL de la web, sin parámetros de seguimiento (`utm_*`, `fbclid`, `gclid`, `igshid`). |
| `employees` | Número de empleados. |
| `mapUrl` | Enlace al mapa. |

Todo dato desconocido es `null`. La disponibilidad de cada campo [depende del proveedor](#proveedores-de-datos).

### Número de empleados

Solo se devuelven datos publicados, **nunca estimaciones**, y casi nunca existen para negocios pequeños.

> **En cadenas, la cifra es el total de la empresa**, no la plantilla de ese local. Procede de Wikidata (propiedad P1128; se elige el valor preferente o más reciente). Cuando OpenStreetMap indica los empleados del propio local, se devuelve ese dato.

Las consultas a Wikidata se agrupan por lotes y, si fallan, la búsqueda responde igualmente con `employees: null`.

### Fiabilidad y rendimiento

- **Cuatro proveedores** intercambiables, con selección automática según los datos descargados y las claves configuradas.
- **Datos locales de Overture Maps**, consultados con DuckDB en decenas de milisegundos, con filtro de calidad configurable y descarga de cualquier zona con un comando.
- **Respaldo automático**: fuera de la zona descargada responde Geoapify u OpenStreetMap, y la respuesta indica quién ha contestado.
- **Reintentos con backoff** ante fallos transitorios de Overpass.
- Tiempo de espera en todas las llamadas a servicios externos, incluidas las consultas DNS.
- **Caché en memoria** con caducidad y tamaño máximo: búsquedas de OpenStreetMap y Geoapify (5 minutos por defecto), direcciones y empleados (24 horas). Los datos de Google no se cachean.
- Respeto del límite de **1 petición por segundo** de Nominatim mediante una cola.

### API y operación

- Errores en formato estándar **RFC 9457** (Problem Details) con códigos estables.
- **`requestId`** en cada error y cabecera `X-Request-Id` en cada respuesta.
- Documentación interactiva con **Scalar** (`/docs`) y especificación **OpenAPI 3.1** (`/openapi.json`), generada a partir de los mismos esquemas que validan las peticiones.
- Endpoint de estado (`/health`).
- **Configuración validada** al arrancar, con mensajes claros si algo es incorrecto.
- Logs estructurados en JSON y cierre ordenado ante `SIGINT` y `SIGTERM`.
- `Dockerfile` multietapa con usuario sin privilegios y comprobación de salud.

### Seguridad

- **Autenticación opcional por clave de API** (`API_KEYS`) en las rutas de `/api`.
- Validación estricta de la entrada: los parámetros desconocidos se rechazan.
- **Límite de peticiones** por IP (60 por minuto por defecto).
- Cabeceras de seguridad con Helmet y CORS configurable, limitado a `GET` y `HEAD`.
- Los errores no exponen trazas, respuestas de terceros ni claves. Las claves de API se envían en cabeceras, nunca en la URL.
- Los logs no registran los parámetros de las peticiones, para no almacenar ubicaciones de usuarios.

### Calidad

- TypeScript en modo estricto y **arquitectura hexagonal**.
- Tests con Vitest y Supertest, sin acceso a la red.

## Inicio rápido

Requisitos: **Node.js 20.19 o superior** y npm.

```bash
git clone https://github.com/riigarXX/places-intelligence-api.git
cd places-intelligence-api
npm install
npm run data:download -- madrid   # recomendado: unos 20 MB, tarda alrededor de un minuto
npm run data:download -- espana   # solo para /api/v1/national: unos 25 MB, tarda unos 4 minutos
npm run dev
```

> El nombre del repositorio empieza por guion, por eso el comando indica la carpeta de destino.

Abre la documentación interactiva en <http://localhost:3000/docs> o prueba directamente:

<http://localhost:3000/api/v1/businesses/nearby?lat=40.4168&lng=-3.7038&radius=300>

No necesitas ninguna clave. Si omites la descarga, la API usa OpenStreetMap, cuyo servidor público se satura con frecuencia.

### Producción

```bash
npm run build
npm start
```

### Docker

La imagen incluye los datos de Overture de la zona `madrid` y las [empresas de España](#get-apiv1national), que se descargan al construirla (unos minutos).

```bash
docker build -t places-intelligence-api .

# Arrancar
docker run --rm -p 3000:3000 places-intelligence-api

# Con tu configuración
docker run --rm -p 3000:3000 --env-file .env places-intelligence-api
```

Overture solo conserva las versiones de los últimos 60 días. Si la versión por defecto ha caducado, la construcción falla: indica una vigente.

```bash
docker build --build-arg OVERTURE_RELEASE=AAAA-MM-DD.N -t places-intelligence-api .
```

Para añadir otras zonas sin reconstruir la imagen, monta un volumen en `/app/data` y descárgalas en él. El volumen se inicializa con los datos de la imagen y después tiene prioridad sobre ellos, también tras reconstruirla.

```bash
docker run --rm -v places-data:/app/data places-intelligence-api node dist/cli/download-data.js --bbox=2.05,41.30,2.25,41.48 --name=barcelona
docker run --rm -p 3000:3000 -v places-data:/app/data places-intelligence-api
```

## Despliegue en Render

El archivo [`render.yaml`](render.yaml) define dos servicios web con Docker, en el plan gratuito y en la región de Frankfurt: la API (`places-intelligence-api`) y la web (`prospect-radar`). Aquí se explica la API; la web necesita su URL y su clave, ver [Despliegue en Render de la web](client/README.md#despliegue-en-render).

1. Sube el repositorio a GitHub, GitLab o Bitbucket.
2. En el [panel de Render](https://dashboard.render.com/), elige **New > Blueprint**, conecta el repositorio y aplica los cambios. Para los valores de la web que pida, sigue [su guía](client/README.md#2a-crear-el-servicio-con-el-blueprint).
3. Espera a que termine la construcción, que incluye la descarga de los datos.
4. En el servicio, abre **Environment** y copia el valor de `API_KEYS`: es la clave que Render ha generado.
5. Comprueba que `https://<tu-servicio>.onrender.com/health` indica `"provider": "overture"`.

| Variable | Valor en `render.yaml` | Para qué |
|---|---|---|
| `API_KEYS` | Generada por Render | Claves de acceso. Para dar una a cada persona, sepáralas por comas (mínimo 16 caracteres cada una). |
| `TRUST_PROXY_HOPS` | `1` | Limita las peticiones por la IP del cliente y no por la del proxy de Render. |
| `RATE_LIMIT_MAX` | No incluida (60) | Si despliegas la web, súbela a `600` en el panel: todos sus visitantes llegan desde la misma IP. |
| `USER_AGENT` | `places-intelligence-api/1.0` | Identificación ante Nominatim y Wikidata. |
| `DUCKDB_MEMORY_LIMIT` | `128MB` | Evita superar los 512 MB de RAM del plan gratuito. |

No definas `PORT`: lo asigna Render. Si dejas `API_KEYS` vacía, la API queda abierta a cualquiera.

### Llamar a la API

Todas las rutas de `/api` necesitan la cabecera `X-API-Key`. `/health`, `/docs` y `/openapi.json` son públicas.

```bash
curl -H "X-API-Key: TU_CLAVE" \
  "https://<tu-servicio>.onrender.com/api/v1/businesses/nearby?lat=40.4168&lng=-3.7038&radius=300"
```

```powershell
Invoke-RestMethod "https://<tu-servicio>.onrender.com/api/v1/categories" -Headers @{ "X-API-Key" = "TU_CLAVE" }
```

En `https://<tu-servicio>.onrender.com/docs` puedes probar la API desde el navegador introduciendo la clave en el apartado de autenticación. No incluyas la clave en el código de una web pública: cualquiera podría leerla.

### Plan gratuito

El servicio **se suspende tras 15 minutos sin tráfico**, y la primera petición posterior tarda alrededor de un minuto en responder. Consulta las [condiciones vigentes](https://render.com/docs/free).

### Actualizar los datos

Los datos forman parte de la imagen, así que se actualizan volviendo a desplegar:

1. Busca la versión actual en el [calendario de versiones](https://docs.overturemaps.org/release-calendar/).
2. En **Environment**, añade `OVERTURE_RELEASE` con ese valor (Render la pasa a la construcción de la imagen).
3. Guarda y vuelve a desplegar.

Si un despliegue falla en la descarga meses después, es porque la versión ha caducado: sigue estos mismos pasos. Mientras tanto, Render mantiene en marcha la última versión desplegada.

## Proveedores de datos

| | Overture Maps | OpenStreetMap | Geoapify | Google Places |
|---|---|---|---|---|
| Valor de `provider` | `overture` | `osm` | `geoapify` | `google` |
| Requiere clave | No | No | Sí, gratuita y sin tarjeta | Sí, con facturación activada |
| Origen de los datos | Fichero local | Overpass API | OpenStreetMap, servido por Geoapify | Google Maps |
| Lugares considerados | Todos los del radio | Todos los del radio | Los 100 más cercanos (configurable) | Los 20 más cercanos |
| Web y teléfono | Muy completos | Incompletos | Incompletos | Completos |
| Email | Sí | Sí | Sí | No |
| Empleados | Pocos casos (cadenas) | Cuando es público | Cuando es público | No |
| Estado de verificación | Probado con datos reales de Madrid | Probado contra una instancia pública de Overpass | Probado con peticiones reales | **Probado solo con respuestas simuladas** |

Cobertura medida en la zona `madrid` (versión 2026-11-18.0, confianza mínima 0,7): **75 % con página web, 93 % con teléfono, 27 % con email**; a 500 m de la Puerta del Sol, 80 % con web y 93 % con teléfono.

**Selección automática** (si no defines `BUSINESS_PROVIDER`): Google si hay `GOOGLE_PLACES_API_KEY`; si no, Overture si hay datos descargados; si no, Geoapify si hay `GEOAPIFY_API_KEY`; si no, OpenStreetMap. La geocodificación de direcciones usa siempre Nominatim.

### Overture Maps (recomendado)

#### Descargar los datos

```bash
npm run data:download -- madrid
```

Descarga el municipio de Madrid y su área metropolitana (unos 278.000 negocios, 18 MB, alrededor de un minuto según la conexión) en `data/overture/madrid.parquet`. No necesita cuenta. Reinicia el servidor y comprueba que `/health` indica `overture`.

Para cualquier otra zona, indica su rectángulo (`minLng,minLat,maxLng,maxLat`) y un nombre:

```bash
npm run data:download -- --bbox=2.05,41.30,2.25,41.48 --name=barcelona
```

Puedes tener varias zonas descargadas a la vez. Sin las dependencias de desarrollo, usa `node dist/cli/download-data.js madrid`.

Los datos nacionales se descargan aparte, en `data/overture/national/espana.parquet`, y solo los usa [`/api/v1/national`](#get-apiv1national):

```bash
npm run data:download -- espana
```

#### Actualizar

Overture publica una versión nueva cada mes y [solo conserva las de los últimos 60 días](https://docs.overturemaps.org/release-calendar/). Para actualizar, indica la versión y reinicia el servidor:

```bash
npm run data:download -- madrid --release=2026-11-18.0
```

También puedes fijarla con `OVERTURE_RELEASE`. La descarga sustituye el fichero solo cuando termina correctamente.

#### Cobertura y respaldo

Si el círculo de búsqueda no cabe entero en una zona descargada, responde el proveedor de respaldo (Geoapify si hay clave; si no, OpenStreetMap). `meta.provider` y `meta.attribution` reflejan quién ha contestado.

#### Calidad de los datos

- Solo se devuelven lugares con confianza igual o superior a `OVERTURE_MIN_CONFIDENCE` (0,7). Bájala para ver más resultados, a costa de más datos erróneos.
- Se descartan los negocios cerrados y las direcciones sin geocodificar que las fuentes acumulan en el centro de la ciudad.
- Un enlace a Facebook, Instagram u otra red social no cuenta como página web.

### Geoapify

Ofrece los datos de OpenStreetMap como servicio gestionado, con un plan gratuito de **3.000 créditos al día** (hasta 5 peticiones por segundo).

1. Regístrate en <https://myprojects.geoapify.com/>.
2. Crea un proyecto.
3. En la sección **API Keys** del proyecto ya hay una clave generada: cópiala.
4. Copia `.env.example` a `.env` y escribe la clave:

   ```env
   GEOAPIFY_API_KEY=tu_clave
   ```

5. Reinicia el servidor y comprueba en <http://localhost:3000/health> que `provider` es `geoapify`.

**Consumo.** Geoapify cobra 1 crédito por cada 20 lugares devueltos. Cada búsqueda pide hasta `GEOAPIFY_MAX_RESULTS` lugares (100 por defecto), para poder filtrar por `hasWebsite` antes de aplicar `limit`:

| Zona | Créditos por búsqueda | Búsquedas al día (plan gratuito) |
|---|---|---|
| Densa (100 lugares o más) | 5 | unas 600 |
| Con unos 40 lugares | 2 | unas 1.500 |

Repetir la misma búsqueda (mismo punto, radio y categoría) mientras está en caché no consume créditos. Consulta los límites vigentes en la [página de precios](https://www.geoapify.com/pricing/).

### Google Places (opcional)

1. Crea una cuenta en <https://console.cloud.google.com/>.
2. En *Facturación*, crea una cuenta de facturación y añade una tarjeta.
3. Crea un proyecto y vincúlalo a esa cuenta de facturación.
4. En *APIs y servicios* > *Biblioteca*, habilita **Places API (New)** (es distinta de la antigua "Places API").
5. En *APIs y servicios* > *Credenciales*, crea una **clave de API**.
6. Restringe la clave a **Places API (New)** y, en las restricciones de aplicación, a la IP de tu servidor.
7. Crea un presupuesto con alertas y limita las cuotas diarias.
8. Añade `GOOGLE_PLACES_API_KEY=tu_clave` a `.env`, reinicia y comprueba que `/health` indica `google`.

**Precio orientativo:** como la API solicita la página web, cada búsqueda entra en una de las tarifas altas de Places: aproximadamente **1.000 llamadas gratuitas al mes** y después unos **35 USD por cada 1.000**. Confírmalo en la [página oficial de precios](https://developers.google.com/maps/billing-and-pricing/pricing) antes de usarlo.

## Configuración

Todas las variables son opcionales. Para cambiarlas, copia `.env.example` a `.env`:

```bash
cp .env.example .env              # Linux y macOS
Copy-Item .env.example .env       # Windows (PowerShell)
```

El servidor lee `.env` al arrancar desde la carpeta actual. Las variables ya definidas en el entorno tienen prioridad.

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP. |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` o `silent`. |
| `BUSINESS_PROVIDER` | automático | `overture`, `geoapify`, `osm` o `google`. Pedir `overture` sin datos, o `geoapify` o `google` sin su clave, impide arrancar. |
| `OVERTURE_DATA_DIR` | `data/overture` | Carpeta de los datos descargados. |
| `OVERTURE_RELEASE` | `2026-11-18.0` | Versión de Overture que descarga `data:download`. |
| `OVERTURE_MIN_CONFIDENCE` | `0.7` | Confianza mínima (0-1) de que el negocio existe. |
| `DUCKDB_MEMORY_LIMIT` | — | Memoria máxima del motor que consulta los datos de Overture, p. ej. `128MB`. Sin definir, puede usar la mayor parte de la RAM. |
| `GEOAPIFY_API_KEY` | — | Clave de Geoapify. |
| `GEOAPIFY_MAX_RESULTS` | `100` | Lugares pedidos a Geoapify por búsqueda (50-500). |
| `GEOAPIFY_URL` | `https://api.geoapify.com/v2/places` | Endpoint de Geoapify Places. |
| `GOOGLE_PLACES_API_KEY` | — | Clave de Places API (New). |
| `GOOGLE_PLACES_URL` | `https://places.googleapis.com/v1/places:searchNearby` | Endpoint de Google Places. |
| `OVERPASS_URL` | `https://overpass-api.de/api/interpreter` | Servidor Overpass. |
| `NOMINATIM_URL` | `https://nominatim.openstreetmap.org` | Geocodificador. |
| `WIKIDATA_SPARQL_URL` | `https://query.wikidata.org/sparql` | Consulta del número de empleados. |
| `API_KEYS` | — | Claves de acceso a `/api`, separadas por comas, de 16 caracteres como mínimo. Se envían en la cabecera `X-API-Key`. Sin definir, no hay autenticación. |
| `USER_AGENT` | `nearby-business-api/1.0` | Identificación de tu aplicación ante los servicios externos. |
| `REQUEST_TIMEOUT_MS` | `10000` | Tiempo máximo para Nominatim, Wikidata, Geoapify y Google. |
| `OVERPASS_TIMEOUT_MS` | `30000` | Tiempo máximo total para Overpass, reintentos incluidos. |
| `CACHE_TTL_SECONDS` | `300` | Duración de la caché de búsquedas. `0` desactiva toda la caché. |
| `CACHE_MAX_ENTRIES` | `500` | Tamaño máximo de la caché. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Ventana del límite de peticiones. |
| `RATE_LIMIT_MAX` | `60` | Peticiones por IP y ventana en `/api`. |
| `CORS_ORIGIN` | `*` | Orígenes permitidos, separados por comas. |
| `TRUST_PROXY_HOPS` | `0` | Número de proxies inversos delante de la API. |

## Uso de la API

| Método y ruta | Descripción |
|---|---|
| `GET /api/v1/businesses/nearby` | Negocios cercanos. |
| `GET /api/v1/leads` | Ranking de clientes potenciales. |
| `GET /api/v1/national` | Empresas de España con todos los datos de contacto. |
| `GET /api/v1/categories` | Categorías disponibles. |
| `GET /health` | Estado del servicio. |
| `GET /docs` | Documentación interactiva. |
| `GET /openapi.json` | Especificación OpenAPI. |

### `GET /api/v1/businesses/nearby`

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `lat`, `lng` | número | — | Coordenadas. Van siempre juntas. |
| `address` | texto (3-200) | — | Dirección, calle o zona. Alternativa a `lat` y `lng`. |
| `radius` | entero (1-5000) | `500` | Radio en metros. |
| `category` | texto | — | Una de las [categorías](#get-apiv1categories). |
| `hasWebsite` | `true` o `false` | — | Filtra según conste o no una web. |
| `limit` | entero (1-50) | `20` | Máximo de resultados. |

Hay que enviar `lat` y `lng`, **o bien** `address`.

Si el servidor tiene `API_KEYS` configurada, añade a cada petición a `/api` la cabecera `X-API-Key: TU_CLAVE`.

### Ejemplos de petición

En el navegador:

```text
http://localhost:3000/api/v1/businesses/nearby?lat=40.4168&lng=-3.7038&radius=300
http://localhost:3000/api/v1/businesses/nearby?address=Gran%20V%C3%ADa%201%2C%20Madrid&limit=5
http://localhost:3000/api/v1/businesses/nearby?address=Malasa%C3%B1a%2C%20Madrid&category=cafe&hasWebsite=false
```

Con curl:

```bash
curl -G http://localhost:3000/api/v1/businesses/nearby \
  --data-urlencode "address=Gran Vía 1, Madrid" \
  --data-urlencode "limit=5"
```

Con PowerShell:

```powershell
$address = [uri]::EscapeDataString("Gran Vía 1, Madrid")
(Invoke-RestMethod "http://localhost:3000/api/v1/businesses/nearby?address=$address&limit=5").data |
  Select-Object name, category, distanceMeters, phone, website
```

### Ejemplo de respuesta

Datos reales de OpenStreetMap en Zúrich, abreviados a dos negocios para mostrar un caso sin dato de empleados y otro con él:

```json
{
  "meta": {
    "location": null,
    "center": { "lat": 47.3744, "lng": 8.541 },
    "radius": 300,
    "total": 588,
    "returned": 2,
    "provider": "osm",
    "attribution": "Datos © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright). Datos de empleados: OpenStreetMap y Wikidata (CC0)."
  },
  "data": [
    {
      "name": "Konshi",
      "category": "restaurant",
      "address": "Uraniastrasse 3, 8001 Zürich",
      "coordinates": { "lat": 47.3740885, "lng": 8.5408521 },
      "distanceMeters": 36,
      "phone": null,
      "email": null,
      "website": "https://konshi-zuerich.ch/",
      "employees": null,
      "mapUrl": "https://www.openstreetmap.org/node/4109042665"
    },
    {
      "name": "McDonald's",
      "category": "fast_food",
      "address": "Bahnhofplatz 5, 8001 Zürich",
      "coordinates": { "lat": 47.3767165, "lng": 8.5403343 },
      "distanceMeters": 262,
      "phone": null,
      "email": null,
      "website": "https://www.mcdonalds.ch/",
      "employees": 200000,
      "mapUrl": "https://www.openstreetmap.org/node/267348518"
    }
  ]
}
```

- `meta.total` cuenta los negocios que cumplen los filtros; `meta.returned`, los devueltos tras aplicar `limit`.
- `meta.location` contiene el lugar interpretado cuando se busca por `address`; con coordenadas es `null`.
- `meta.center` es el punto desde el que se ha buscado: las coordenadas enviadas o, con `address`, las que ha devuelto el geocodificador.
- `website: null` significa que **la fuente no tiene ninguna web registrada**, no que el negocio carezca de ella con seguridad.
- `employees` en una cadena (como McDonald's en el ejemplo) es el total de la empresa.

### `GET /api/v1/leads`

Ranking de clientes potenciales para quien vende páginas web y presencia digital a negocios locales.

```text
http://localhost:3000/api/v1/leads?address=Calle%20Fuencarral%2C%20Madrid&minScore=70
```

Admite `lat` y `lng` o `address`, `radius`, `category` y `limit`, con los mismos valores que la búsqueda de negocios, y además:

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `minScore` | entero (0-100) | `0` | Puntuación mínima. |

#### Puntuación

| Criterio | Puntos |
|---|---|
| No tiene web propia (tener solo redes sociales cuenta como no tenerla) | +40 |
| Tiene teléfono | +25 |
| El teléfono es un móvil español (`+34` 6xx o 7xx), que suele contestar el dueño | +5 |
| Tiene email | +10 |
| No consta web, pero el email tiene dominio propio (no Gmail, Hotmail, Outlook, Yahoo, de una operadora, etc.): probablemente sí la tiene | -25 |
| Sector con mucho potencial: `restaurant`, `cafe`, `bar`, `bakery`, `beauty`, `fitness`, `health`, `car_repair`, `clothing`, `shop`, `hotel`, `entertainment` | +20 |
| Sector con potencial medio: `fast_food`, `pharmacy`, `education`, `office` | +10 |
| Sector con poco potencial: `bank`, `fuel`, `supermarket` | 0 |
| Es una cadena | -50 |
| No tiene teléfono ni email | la puntuación no pasa de 30 |

El resultado se limita al intervalo 0-100. `priority` es `high` desde 70, `medium` desde 40 y `low` por debajo. A igual puntuación, va primero el más cercano. Los pesos están en [`src/domain/lead-scoring.ts`](src/domain/lead-scoring.ts).

Se considera **cadena** un negocio que cumpla alguna de estas condiciones:

- Tiene marca o ficha de organización en Wikidata.
- El local declara 50 empleados o más.
- Su nombre se repite 3 veces o más en la zona buscada.
- Su nombre coincide con una marca presente en la zona.
- Está en una lista corta de cadenas conocidas (bancos, comida rápida, supermercados, telefonía…), en [`src/domain/lead-zone.ts`](src/domain/lead-zone.ts).

Antes de puntuar se **unen las fichas duplicadas** (mismo nombre y teléfono) y se **descartan las mal ubicadas**: las que tienen un código postal de otra provincia cuando al menos el 80 % de la zona pertenece a una.

Se puntúan todos los negocios del radio, no solo los más cercanos (con Overture u OpenStreetMap). En Madrid, un radio de 5.000 metros (unos 46.000 negocios) se resuelve en alrededor de un segundo.

#### Respuesta

Ejemplo con datos ficticios:

```json
{
  "meta": {
    "location": null,
    "radius": 500,
    "total": 1922,
    "returned": 1,
    "provider": "overture",
    "attribution": "..."
  },
  "data": [
    {
      "rank": 1,
      "score": 90,
      "priority": "high",
      "reasons": [
        "Solo redes sociales, sin web propia (+40)",
        "Tiene teléfono (+25)",
        "Es un móvil, suele contestar el dueño (+5)",
        "Sector con mucho potencial (+20)"
      ],
      "name": "Peluquería Ejemplo",
      "category": "beauty",
      "address": "Calle de Ejemplo, 1, 28004 Madrid",
      "distanceMeters": 54,
      "phone": "+34600000000",
      "email": null,
      "website": null,
      "socialMedia": { "instagram": "https://www.instagram.com/ejemplo" },
      "mapUrl": "https://www.openstreetmap.org/?mlat=40.4289&mlon=-3.7027#map=19/40.4289/-3.7027"
    }
  ]
}
```

`socialMedia` solo se incluye cuando falta el teléfono o el email, como vía alternativa de contacto.

> Los resultados incluyen datos de contacto que pueden ser personales (autónomos). Si los usas para captación comercial, cumple el RGPD y la normativa sobre comunicaciones comerciales.

### `GET /api/v1/national`

Las primeras empresas de toda España que tienen la **ficha completa**. No necesita ubicación, pero admite [limitarlas a una zona](#filtrar-por-zona).

```text
http://localhost:3000/api/v1/national
http://localhost:3000/api/v1/national?category=hotel&limit=50
http://localhost:3000/api/v1/national?bbox=-3.72,40.41,-3.69,40.43
http://localhost:3000/api/v1/national?lat=40.4168&lng=-3.7038&radius=800
http://localhost:3000/api/v1/national?address=Gran%20Vía%2028,%20Madrid
```

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `limit` | entero (1-300) | `300` | Máximo de empresas. |
| `category` | texto | — | Una de las [categorías](#get-apiv1categories). |
| `bbox` | `minLng,minLat,maxLng,maxLat` | — | Rectángulo, de cualquier tamaño. Cada mínimo debe ser menor que su máximo. |
| `lat`, `lng` | número | — | Centro de la búsqueda. Van juntos. |
| `address` | texto (3-200) | — | Alternativa a `lat` y `lng`; se geocodifica con Nominatim. |
| `radius` | entero (1-5000) | `500` | Metros alrededor del punto o la dirección. |

#### Filtrar por zona

Hay tres formas, excluyentes entre sí: sin zona (toda España), `bbox`, o un punto (`lat` y `lng`, o `address`) con `radius`. Mezclarlas, o enviar `radius` sin punto, devuelve `400`. Todas se combinan con `category` y `limit`.

El formato de la respuesta y el orden no cambian: `rank` empieza en 1 dentro del resultado y `meta.total` cuenta las coincidencias de la zona. Una zona sin empresas responde `200` con `data` vacío.

`meta.location` es `null` sin zona y con `bbox`. Con un punto o una dirección indica dónde se ha buscado:

```json
"location": { "center": { "lat": 40.4203, "lng": -3.7019 }, "radius": 500, "address": "Gran Vía, Centro, Madrid, España" }
```

`address` es lo que ha interpretado el geocodificador, o `null` si se enviaron coordenadas.

Si llamas a este endpoint al mover un mapa, espera a que el usuario pare (unos 500 ms) y cancela la petición anterior: cada una cuenta para el [límite de peticiones](#configuración) (60 por minuto por defecto). Recorta `bbox` a los rangos válidos si el mapa permite alejarse más allá.

Requiere haber descargado los datos nacionales y reiniciado el servidor; si no, responde `503` con el código `NATIONAL_DATA_UNAVAILABLE`:

```bash
npm run data:download -- espana
```

Funciona con cualquier `BUSINESS_PROVIDER`, porque siempre consulta ese fichero. Con la versión 2026-11-18.0 contiene unas 259.000 empresas (25 MB), de las que unas 190.000 superan la confianza mínima por defecto; la descarga tarda unos 4 minutos según la conexión.

#### Qué empresas entran

- Tienen **todos** estos datos: nombre, categoría, calle, código postal, localidad, teléfono, email, web propia y al menos una red social (Facebook, Instagram, X, TikTok, YouTube o LinkedIn). Empleados, horario y valoración no existen en Overture.
- La web no puede ser un perfil de red social ni una página de un tercero (WhatsApp, Linktree, Tripadvisor, Booking, acortadores, etc.).
- Su dirección es de España (península, islas, Ceuta y Melilla) y no constan como cerradas.
- Superan `OVERTURE_MIN_CONFIDENCE`.
- **Una sola ficha por dominio web**, la de mayor confianza, para que una cadena no ocupe toda la lista. Las webs alojadas en un dominio compartido (`sites.google.com`, `*.wixsite.com`, `*.business.site`…) cuentan como empresas distintas.

El orden es la confianza de Overture en que la empresa existe, de mayor a menor. No mide tamaño, facturación ni popularidad.

#### Respuesta

Ejemplo con datos ficticios:

```json
{
  "meta": { "total": 12345, "returned": 1, "attribution": "...", "location": null },
  "data": [
    {
      "rank": 1,
      "name": "Hotel Ejemplo",
      "category": "hotel",
      "address": "Calle de Ejemplo, 1, 28004 Madrid",
      "province": "Madrid",
      "phone": "+34910000000",
      "email": "info@hotel.example.com",
      "website": "https://hotel.example.com/",
      "socialMedia": { "facebook": "https://www.facebook.com/ejemplo" },
      "coordinates": { "lat": 40.4289, "lng": -3.7027 },
      "cybersecurity": {
        "status": "detected",
        "providers": [
          { "name": "Proofpoint", "type": "email_security", "evidence": "MX mx1.example.pphosted.com" }
        ]
      }
    }
  ]
}
```

`province` es el nombre de la provincia (o de Ceuta o Melilla) según los dos primeros dígitos del código postal; `null` si no es válido.

`meta.total` cuenta las empresas que cumplen los filtros de zona y categoría, antes de aplicar `limit`. Las coordenadas pueden ser aproximadas (por ejemplo, el centro de la localidad) cuando la fuente no sabe situar la dirección.

#### Ciberseguridad

> **Es una inferencia, no un dato.** Qué empresa protege a cada negocio no es información pública. La API solo puede deducirlo de las huellas que algunos servicios dejan en el DNS, así que **no ver nada no significa que no tenga nada contratado**: antivirus, cortafuegos, copias de seguridad, auditorías, consultoras o un servicio gestionado no se pueden detectar desde fuera.

Se consultan **únicamente registros DNS públicos** del dominio de la web y del dominio del email si es propio (no Gmail, Hotmail, etc.). No se hace ninguna petición ni escaneo contra los servidores de las empresas.

| `type` | Registros | Servicios reconocidos |
|---|---|---|
| `email_security` | MX e `include` de SPF | Proofpoint, Mimecast, Barracuda, Sophos, Trend Micro, Cisco, Fortinet, Hornetsecurity, Symantec (Broadcom), Forcepoint, Trellix, Check Point, AppRiver |
| `web_protection` | NS del dominio y CNAME de la web | Cloudflare, Imperva, Akamai, Sucuri, F5, Radware |
| `dmarc_monitoring` | Destinatarios `rua` y `ruf` de `_dmarc` | dmarcian, Valimail, Agari, Proofpoint, Red Sift OnDMARC, EasyDMARC, DMARC Analyzer, PowerDMARC, Sendmarc, URIports, Postmark, Cloudflare |

El correo y el alojamiento corrientes (Google Workspace, Microsoft 365, hosting) no cuentan. Las firmas están en [`src/domain/cybersecurity-signatures.ts`](src/domain/cybersecurity-signatures.ts).

| `status` | Significado |
|---|---|
| `detected` | Al menos un servicio, listado en `providers` con el registro que lo demuestra (`evidence`). |
| `not_detected` | Todas las consultas han respondido y ninguna muestra un servicio conocido. |
| `unknown` | No se ha podido comprobar: alguna consulta ha fallado o no ha respondido a tiempo, o la empresa no tiene dominio propio (su web está en Wix, Google Sites, un portal educativo… y su email es genérico). |

Cómo interpretarlo:

- En cadenas y franquicias, el dominio es el de la matriz: el servicio es el de la marca, no necesariamente el de ese local.
- Una huella indica que el dominio apunta a ese proveedor, no qué plan tiene contratado ni si está bien configurado. En particular, **Cloudflare** detectado solo por NS puede ser un uso gratuito como gestor de DNS, sin protección activada.
- Un servicio de DMARC vigila la suplantación del correo; no equivale a tener protegida la empresa.

La primera petición hace unas consultas por empresa y con 300 tarda unos segundos. Esta fase tiene un máximo de 12 segundos sin zona y de 5 con zona: lo que falte sale como `unknown` y se completa en segundo plano, así que repetir la petición lo muestra. Muchas zonas nuevas seguidas comparten las mismas consultas simultáneas y dejan más `unknown`. Las respuestas se guardan en memoria 24 horas y los fallos, 5 minutos. `CACHE_TTL_SECONDS=0` desactiva esta caché.

### `GET /api/v1/categories`

Devuelve `{ "data": [{ "id": "restaurant", "name": "Restaurantes" }, ...] }`.

| `id` | Categoría | `id` | Categoría |
|---|---|---|---|
| `restaurant` | Restaurantes | `fitness` | Gimnasios y deporte |
| `cafe` | Cafeterías | `bank` | Bancos |
| `bar` | Bares y pubs | `hotel` | Alojamiento |
| `fast_food` | Comida rápida | `fuel` | Gasolineras |
| `bakery` | Panaderías y pastelerías | `car_repair` | Talleres mecánicos |
| `supermarket` | Supermercados y alimentación | `education` | Educación |
| `clothing` | Ropa y calzado | `entertainment` | Ocio y cultura |
| `shop` | Otras tiendas | `office` | Oficinas y servicios profesionales |
| `pharmacy` | Farmacias | `beauty` | Peluquería y belleza |
| `health` | Salud (clínicas, médicos, dentistas) | | |

Un resultado de Google que no encaje en ninguna se devuelve como `other`.

### `GET /health`

```json
{ "status": "ok", "provider": "geoapify", "uptimeSeconds": 42 }
```

### Usar la ubicación del usuario

El servidor no puede conocer la ubicación del usuario: el cliente la obtiene y la envía. En una página web:

```js
navigator.geolocation.getCurrentPosition(
  async ({ coords }) => {
    const params = new URLSearchParams({ lat: coords.latitude, lng: coords.longitude, radius: 500 });
    const response = await fetch(`http://localhost:3000/api/v1/businesses/nearby?${params}`);
    const body = await response.json();

    if (!response.ok) {
      console.error(body.code, body.detail);
      return;
    }
    console.table(body.data, ['name', 'distanceMeters', 'phone', 'website']);
  },
  (error) => console.error('No se pudo obtener la ubicación:', error.message),
  { enableHighAccuracy: true, timeout: 10_000 },
);
```

La geolocalización del navegador solo funciona en páginas servidas por HTTPS o en `localhost`.

## Errores

Todos los errores siguen [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), con `Content-Type: application/problem+json`. Usa `code` en tu lógica (es estable) y `requestId` para localizar la petición en los logs.

```json
{
  "type": "urn:nearby-business-api:problem:validation-failed",
  "title": "Parámetros no válidos",
  "status": 400,
  "code": "VALIDATION_FAILED",
  "detail": "La petición contiene parámetros no válidos.",
  "instance": "/api/v1/businesses/nearby",
  "requestId": "3f2b8c1e-9a4d-4f6b-8e21-7c5d0a9b1f34",
  "errors": [{ "field": "radius", "message": "Debe ser un número entero entre 1 y 5000." }]
}
```

| `code` | HTTP | Cuándo ocurre | Qué hacer |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | Parámetros no válidos o incompatibles. | Revisa `errors`. |
| `LOCATION_REQUIRED` | 400 | No se envió `lat`/`lng` ni `address`. | Envía una ubicación. |
| `UNAUTHORIZED` | 401 | Falta la cabecera `X-API-Key` o la clave no es válida. Solo si el servidor tiene `API_KEYS`. | Envía una clave válida. |
| `ADDRESS_NOT_FOUND` | 404 | No se ha podido localizar la dirección. | Añade ciudad o país. |
| `ROUTE_NOT_FOUND` | 404 | La ruta no existe. | Consulta `/docs`. |
| `RATE_LIMIT_EXCEEDED` | 429 | Demasiadas peticiones desde tu IP. | Espera lo que indique `Retry-After`. |
| `INTERNAL_ERROR` | 500 | Error inesperado. | Revisa los logs con el `requestId`. |
| `BUSINESS_PROVIDER_UNAVAILABLE` | 502 | El proveedor falla, está saturado o rechaza la petición (cuota o clave). | Reintenta más tarde; revisa los logs. |
| `GEOCODING_PROVIDER_UNAVAILABLE` | 502 | Nominatim falla o hay demasiadas direcciones en cola. | Reintenta, o usa `lat`/`lng`. |
| `NATIONAL_DATA_UNAVAILABLE` | 503 | No se han descargado los datos nacionales. Solo en `/api/v1/national`. | Ejecuta `npm run data:download -- espana` y reinicia. |
| `PROVIDER_TIMEOUT` | 504 | Un servicio externo tarda demasiado. | Reduce `radius`, indica `category` o reintenta. |

## Arquitectura

Arquitectura hexagonal (puertos y adaptadores): las dependencias apuntan siempre hacia dentro.

```text
             HTTP (Express)                         Servicios externos
        ┌──────────────────────┐            ┌───────────────────────────────┐
        │ rutas · controladores│            │ Overture  Overpass  Geoapify  │
        │ validación · errores │            │ Google Nominatim Wikidata DNS │
        └──────────┬───────────┘            └───────────────▲───────────────┘
                   │ adaptador de entrada                   │ adaptadores de salida
        ┌──────────▼────────────────────────────────────────┴───────────────┐
        │ application                                                       │
        │   casos de uso: FindNearbyBusinesses, ListCategories              │
        │   puertos: BusinessProvider, Geocoder, EmployeeDataProvider, Cache│
        │            CompanyDirectory, CybersecurityInspector               │
        │        ┌───────────────────────────────────────────────┐          │
        │        │ domain: Business, Coordinates, Category,      │          │
        │        │         errores de dominio (sin dependencias) │          │
        │        └───────────────────────────────────────────────┘          │
        └───────────────────────────────────────────────────────────────────┘
```

```text
src/
  domain/                 modelo y reglas puras
  application/
    ports/                interfaces que necesita la aplicación
    use-cases/            lógica de cada operación
  infrastructure/
    providers/            overture/, overpass/, geoapify/, google-places/, nominatim/, wikidata/
    cache/                caché en memoria
    dns/                  detección de servicios de ciberseguridad por DNS
    http/                 app, rutas, controladores, esquemas, middlewares, OpenAPI
    config/               variables de entorno validadas
    logging/
  cli/                    descarga de datos
  container.ts            composición: elige los adaptadores según la configuración
  server.ts               arranque
```

Para añadir otra fuente de datos basta con implementar `BusinessProvider` y registrarlo en `container.ts`.

**Stack:** Node.js, TypeScript, Express 5, DuckDB, Zod, `zod-to-openapi`, Scalar, Pino, Helmet, Vitest y Supertest.

## Desarrollo

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga automática. |
| `npm run data:download -- madrid` | Descarga los datos de Overture de una zona. |
| `npm run data:download -- espana` | Descarga las empresas de España con la ficha completa. |
| `npm run typecheck` | Comprueba los tipos. |
| `npm test` | Ejecuta los tests. |
| `npm run build` | Compila a `dist/`. |
| `npm start` | Ejecuta la versión compilada. |

## Solución de problemas

### El servidor no arranca: "No hay datos de Overture"

Has definido `BUSINESS_PROVIDER=overture` sin descargar datos. Ejecuta `npm run data:download -- madrid`, o quita esa variable.

### La descarga de datos falla

Lo más habitual es que la versión pedida ya no esté publicada. Consulta la actual en el [calendario de versiones](https://docs.overturemaps.org/release-calendar/) y pásala con `--release`.

### `meta.provider` no es `overture`

La búsqueda cae fuera de las zonas descargadas, o hay una `BUSINESS_PROVIDER` o una clave de Google configurada que tiene prioridad.

### Con OpenStreetMap devuelve 502 o 504

Lo más probable es que el servidor público `overpass-api.de` esté saturado. La API reintenta los HTTP 429, 502, 503 y 504 hasta 3 veces (tras 1, 2 y 4 segundos, respetando un `Retry-After` de hasta 10) sin superar `OVERPASS_TIMEOUT_MS`. Si el error persiste:

1. **[Descarga los datos de Overture](#overture-maps-recomendado)** (recomendado) o [configura Geoapify](#geoapify).
2. Reintenta pasados unos minutos.
3. Cambia de servidor con `OVERPASS_URL`. Para una prueba rápida sirve `https://overpass.osm.ch/api/interpreter`, que **solo tiene datos de Suiza**.
4. Monta una [instancia propia de Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API/Installation).

### Con Geoapify devuelve 502

Busca en los logs `Geoapify respondió con HTTP ...`:

| HTTP | Causa | Solución |
|---|---|---|
| 401 o 403 | Clave incorrecta o restringida a otra IP u origen. | Revisa `GEOAPIFY_API_KEY` y sus restricciones. |
| 429 | Cuota agotada o demasiadas peticiones por segundo. | Espera, reduce `GEOAPIFY_MAX_RESULTS` o amplía el plan. |
| 5xx | Fallo de Geoapify. | Reintenta más tarde. |

### `/health` no indica el proveedor esperado

Comprueba que el archivo se llama exactamente `.env`, que está en la carpeta desde la que arrancas y que has reiniciado el servidor. Una variable definida en el entorno tiene prioridad sobre `.env`. Sin `BUSINESS_PROVIDER`, la clave de Google y los datos de Overture tienen prioridad sobre Geoapify.

## Limitaciones

- **Clientes potenciales:** la puntuación es orientativa. "Sin web" significa que la fuente no tiene ninguna registrada, así que conviene comprobarlo antes de contactar. La detección de cadenas puede dejar pasar alguna o marcar un negocio independiente con un nombre común, y el filtro por provincia no detecta fichas mal ubicadas dentro de la misma. Con Geoapify solo se puntúan los `GEOAPIFY_MAX_RESULTS` negocios más cercanos (100 por defecto) y con Google Places los 20 más cercanos, que además no aporta email ni marca.

- **Overture:** Agrega fuentes muy diversas, así que contiene duplicados, negocios que ya no existen y direcciones que no coinciden con las coordenadas. Pocos registros identifican la cadena en Wikidata (alrededor del 2 % en Madrid), por lo que el número de empleados casi nunca está disponible. Los datos son tan recientes como tu última descarga.
- **Ciberseguridad** (`/api/v1/national`): se infiere del DNS público y solo ve algunos tipos de servicio. `not_detected` no significa que la empresa no esté protegida. Ver [cómo se detecta](#ciberseguridad). El servidor necesita poder hacer consultas DNS salientes.
- La información de OpenStreetMap la mantienen voluntarios y puede estar incompleta o desactualizada. Solo se incluyen elementos con nombre.
- Casi ningún negocio pequeño publica su número de empleados.
- En negocios dibujados como edificio o recinto, la distancia se mide a su centro.
- **Geoapify:** solo se consideran los `GEOAPIFY_MAX_RESULTS` lugares más cercanos. En zonas densas `meta.total` no pasa de esa cifra y `hasWebsite` filtra dentro de ese conjunto.
- **Google Places:** como máximo 20 resultados, sin paginación; `hasWebsite` filtra solo entre esos 20. No aporta empleados ni email. Revisa sus términos antes de mostrar los datos.
- Los servidores públicos de Overpass y Nominatim son para desarrollo y poco tráfico. Para producción usa un proveedor gestionado o instancias propias y define un `USER_AGENT` propio.
- La caché y el límite de peticiones viven en memoria: no se comparten entre instancias.
- **La autenticación es básica:** claves estáticas, sin usuarios, permisos ni cuotas por clave. El límite de peticiones es por IP. Para revocar una clave hay que quitarla de `API_KEYS` y reiniciar. Si expones la API a internet, define `API_KEYS`, especialmente si usas un proveedor de pago.

## Atribución de datos

Si muestras los datos obtenidos con esta API, debes incluir la atribución que devuelve en `meta.attribution`.

- **Overture Maps:** datos de [Overture Maps Foundation](https://overturemaps.org/). El tema de lugares combina fuentes bajo [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/) (Meta, Microsoft y otras), Apache-2.0 (Foursquare, Copyright 2024 Foursquare Labs, Inc.) y CC0 (AllThePlaces). Consulta la [página de atribución y licencias](https://docs.overturemaps.org/attribution/).
- **OpenStreetMap:** datos © colaboradores de OpenStreetMap, bajo licencia [ODbL](https://www.openstreetmap.org/copyright).
- **Nominatim:** sujeto a su [política de uso](https://operations.osmfoundation.org/policies/nominatim/).
- **Wikidata:** datos bajo [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- **Geoapify:** "Powered by [Geoapify](https://www.geoapify.com/)", según sus [términos](https://www.geoapify.com/terms-and-conditions/).
- **Google Places:** sujeto a los [términos de Google Maps Platform](https://cloud.google.com/maps-platform/terms).
