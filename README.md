# Places Intelligence API

API REST que, a partir de unas coordenadas, una calle o una zona, devuelve los **negocios cercanos** con la información disponible sobre cada uno: distancia, página web, contacto, horario, redes sociales, accesibilidad y número de empleados cuando es un dato público.

Funciona sin registro con datos de [OpenStreetMap](https://www.openstreetmap.org/), y puede usar [Geoapify](https://www.geoapify.com/) (recomendado) o Google Places como fuente.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020.19-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![OpenAPI](https://img.shields.io/badge/OpenAPI-3.1-6BA539?logo=openapiinitiative&logoColor=white)

## Contenido

- [Características](#características)
- [Inicio rápido](#inicio-rápido)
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

### Datos de cada negocio

| Campo | Contenido |
|---|---|
| `id` | Identificador, con prefijo del proveedor. |
| `name`, `category` | Nombre y categoría. |
| `distanceMeters`, `coordinates` | Distancia al punto de búsqueda y posición. |
| `address`, `phone`, `email` | Dirección y contacto. |
| `website` | Si consta una web (`available`) y su URL. |
| `employees` | Número de empleados, con su alcance y su fuente. |
| `openingHours` | Horario de apertura. |
| `rating` | Valoración y número de reseñas (solo Google Places). |
| `socialMedia` | Facebook, Instagram, X, TikTok, YouTube y LinkedIn. |
| `wheelchairAccessible` | Accesibilidad en silla de ruedas. |
| `brand` | Marca o cadena. |
| `mapUrl` | Enlace al mapa. |

Todo dato desconocido es `null`. La disponibilidad de cada campo [depende del proveedor](#proveedores-de-datos).

### Número de empleados

Solo se devuelven datos publicados, **nunca estimaciones**:

| `scope` | `source` | Significado |
|---|---|---|
| `location` | `openstreetmap` | Empleados de ese local (etiqueta `employees` de OpenStreetMap). |
| `organization` | `wikidata` | Empleados de **toda la empresa o cadena** (propiedad P1128 de Wikidata; se elige el valor preferente o más reciente). |
| `null` | `null` | Desconocido (`known: false`). Es lo habitual en negocios pequeños. |

Las consultas a Wikidata se agrupan por lotes y, si fallan, la búsqueda responde igualmente con los empleados como desconocidos.

### Fiabilidad y rendimiento

- **Tres proveedores** intercambiables, con selección automática según las claves configuradas.
- **Reintentos con backoff** ante fallos transitorios de Overpass.
- Tiempo de espera en todas las llamadas a servicios externos.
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
git clone https://github.com/riigarXX/-places-intelligence-api.git places-intelligence-api
cd places-intelligence-api
npm install
npm run dev
```

> El nombre del repositorio empieza por guion, por eso el comando indica la carpeta de destino.

Abre la documentación interactiva en <http://localhost:3000/docs> o prueba directamente:

<http://localhost:3000/api/v1/businesses/nearby?lat=40.4168&lng=-3.7038&radius=300>

No necesitas ninguna clave para empezar, aunque se recomienda [configurar Geoapify](#geoapify-recomendado) porque el servidor público de OpenStreetMap se satura con frecuencia.

### Producción

```bash
npm run build
npm start
```

### Docker

```bash
docker build -t places-intelligence-api .
docker run --rm -p 3000:3000 places-intelligence-api
# Con tu configuración:
docker run --rm -p 3000:3000 --env-file .env places-intelligence-api
```

La construcción de la imagen todavía no se ha verificado.

## Proveedores de datos

| | OpenStreetMap | Geoapify | Google Places |
|---|---|---|---|
| Valor de `provider` | `osm` | `geoapify` | `google` |
| Requiere clave | No | Sí, gratuita y sin tarjeta | Sí, con facturación activada |
| Origen de los datos | Overpass API | OpenStreetMap, servido por Geoapify | Google Maps |
| Lugares considerados por búsqueda | Todos los del radio | Los 100 más cercanos (configurable) | Los 20 más cercanos |
| Empleados | Sí, cuando es público | Sí, cuando es público | No |
| Email, redes sociales y marca | Sí | Sí | No |
| Valoraciones | No | No | Sí |
| Estado de verificación | Probado contra una instancia pública de Overpass | Probado con peticiones reales (Madrid: coordenadas, calle y zona) | **Probado solo con respuestas simuladas** |

**Selección automática** (si no defines `BUSINESS_PROVIDER`): Google si hay `GOOGLE_PLACES_API_KEY`; si no, Geoapify si hay `GEOAPIFY_API_KEY`; si no, OpenStreetMap. La geocodificación de direcciones usa siempre Nominatim.

### Geoapify (recomendado)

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
| `BUSINESS_PROVIDER` | automático | `osm`, `geoapify` o `google`. Pedir `geoapify` o `google` sin su clave impide arrancar. |
| `GEOAPIFY_API_KEY` | — | Clave de Geoapify. |
| `GEOAPIFY_MAX_RESULTS` | `100` | Lugares pedidos a Geoapify por búsqueda (50-500). |
| `GEOAPIFY_URL` | `https://api.geoapify.com/v2/places` | Endpoint de Geoapify Places. |
| `GOOGLE_PLACES_API_KEY` | — | Clave de Places API (New). |
| `GOOGLE_PLACES_URL` | `https://places.googleapis.com/v1/places:searchNearby` | Endpoint de Google Places. |
| `OVERPASS_URL` | `https://overpass-api.de/api/interpreter` | Servidor Overpass. |
| `NOMINATIM_URL` | `https://nominatim.openstreetmap.org` | Geocodificador. |
| `WIKIDATA_SPARQL_URL` | `https://query.wikidata.org/sparql` | Consulta del número de empleados. |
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
  Select-Object name, category, distanceMeters, @{ n = "web"; e = { $_.website.url } }
```

### Ejemplo de respuesta

Datos reales de OpenStreetMap en Zúrich, abreviados a dos negocios para mostrar un caso sin dato de empleados y otro con él:

```json
{
  "meta": {
    "center": { "lat": 47.3744, "lng": 8.541 },
    "resolvedAddress": null,
    "radius": 300,
    "total": 588,
    "returned": 2,
    "provider": "osm",
    "attribution": "Datos © colaboradores de OpenStreetMap, licencia ODbL (https://www.openstreetmap.org/copyright). Datos de empleados: OpenStreetMap y Wikidata (CC0)."
  },
  "data": [
    {
      "id": "osm:node/4109042665",
      "name": "Konshi",
      "category": "restaurant",
      "distanceMeters": 36,
      "coordinates": { "lat": 47.3740885, "lng": 8.5408521 },
      "address": "Uraniastrasse 3, 8001 Zürich",
      "phone": null,
      "email": null,
      "website": { "available": true, "url": "https://konshi-zuerich.ch/" },
      "employees": { "known": false, "count": null, "scope": null, "source": null },
      "openingHours": "Mo-Fr 10:30-21:00; Sa 11:30-21:00",
      "rating": null,
      "socialMedia": null,
      "wheelchairAccessible": null,
      "brand": null,
      "mapUrl": "https://www.openstreetmap.org/node/4109042665"
    },
    {
      "id": "osm:node/267348518",
      "name": "McDonald's",
      "category": "fast_food",
      "distanceMeters": 262,
      "coordinates": { "lat": 47.3767165, "lng": 8.5403343 },
      "address": "Bahnhofplatz 5, 8001 Zürich",
      "phone": null,
      "email": null,
      "website": { "available": true, "url": "https://www.mcdonalds.ch/" },
      "employees": { "known": true, "count": 200000, "scope": "organization", "source": "wikidata" },
      "openingHours": "Mo-We 08:00-01:00, Th 08:00-03:00, Fr 08:00-06:00, Sa 08:00-07:00, Su,PH 09:00-01:00",
      "rating": null,
      "socialMedia": null,
      "wheelchairAccessible": null,
      "brand": "McDonald's",
      "mapUrl": "https://www.openstreetmap.org/node/267348518"
    }
  ]
}
```

- `meta.total` cuenta los negocios que cumplen los filtros; `meta.returned`, los devueltos tras aplicar `limit`.
- `meta.resolvedAddress` contiene el lugar interpretado cuando se busca por `address`.
- `website.available: false` significa que **la fuente no tiene ninguna web registrada**, no que el negocio carezca de ella con seguridad.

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
    console.table(body.data.map(({ name, distanceMeters, website }) => ({ name, distanceMeters, web: website.url })));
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
| `ADDRESS_NOT_FOUND` | 404 | No se ha podido localizar la dirección. | Añade ciudad o país. |
| `ROUTE_NOT_FOUND` | 404 | La ruta no existe. | Consulta `/docs`. |
| `RATE_LIMIT_EXCEEDED` | 429 | Demasiadas peticiones desde tu IP. | Espera lo que indique `Retry-After`. |
| `INTERNAL_ERROR` | 500 | Error inesperado. | Revisa los logs con el `requestId`. |
| `BUSINESS_PROVIDER_UNAVAILABLE` | 502 | El proveedor falla, está saturado o rechaza la petición (cuota o clave). | Reintenta más tarde; revisa los logs. |
| `GEOCODING_PROVIDER_UNAVAILABLE` | 502 | Nominatim falla o hay demasiadas direcciones en cola. | Reintenta, o usa `lat`/`lng`. |
| `PROVIDER_TIMEOUT` | 504 | Un servicio externo tarda demasiado. | Reduce `radius`, indica `category` o reintenta. |

## Arquitectura

Arquitectura hexagonal (puertos y adaptadores): las dependencias apuntan siempre hacia dentro.

```text
             HTTP (Express)                         Servicios externos
        ┌──────────────────────┐            ┌───────────────────────────────┐
        │ rutas · controladores│            │ Overpass  Geoapify  Google    │
        │ validación · errores │            │ Nominatim  Wikidata  caché    │
        └──────────┬───────────┘            └───────────────▲───────────────┘
                   │ adaptador de entrada                   │ adaptadores de salida
        ┌──────────▼────────────────────────────────────────┴───────────────┐
        │ application                                                       │
        │   casos de uso: FindNearbyBusinesses, ListCategories              │
        │   puertos: BusinessProvider, Geocoder, EmployeeDataProvider, Cache│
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
    providers/            overpass/, geoapify/, google-places/, nominatim/, wikidata/
    cache/                caché en memoria
    http/                 app, rutas, controladores, esquemas, middlewares, OpenAPI
    config/               variables de entorno validadas
    logging/
  container.ts            composición: elige los adaptadores según la configuración
  server.ts               arranque
```

Para añadir otra fuente de datos basta con implementar `BusinessProvider` y registrarlo en `container.ts`.

**Stack:** Node.js, TypeScript, Express 5, Zod, `zod-to-openapi`, Scalar, Pino, Helmet, Vitest y Supertest.

## Desarrollo

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga automática. |
| `npm run typecheck` | Comprueba los tipos. |
| `npm test` | Ejecuta los tests. |
| `npm run build` | Compila a `dist/`. |
| `npm start` | Ejecuta la versión compilada. |

## Solución de problemas

### Con OpenStreetMap devuelve 502 o 504

Lo más probable es que el servidor público `overpass-api.de` esté saturado. La API reintenta los HTTP 429, 502, 503 y 504 hasta 3 veces (tras 1, 2 y 4 segundos, respetando un `Retry-After` de hasta 10) sin superar `OVERPASS_TIMEOUT_MS`. Si el error persiste:

1. **[Configura Geoapify](#geoapify-recomendado)** (recomendado).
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

Comprueba que el archivo se llama exactamente `.env`, que está en la carpeta desde la que arrancas y que has reiniciado el servidor. Una variable definida en el entorno tiene prioridad sobre `.env`, y la clave de Google tiene prioridad sobre la de Geoapify salvo que definas `BUSINESS_PROVIDER`.

## Limitaciones

- La información de OpenStreetMap la mantienen voluntarios y puede estar incompleta o desactualizada. Solo se incluyen elementos con nombre.
- Casi ningún negocio pequeño publica su número de empleados.
- En negocios dibujados como edificio o recinto, la distancia se mide a su centro.
- **Geoapify:** solo se consideran los `GEOAPIFY_MAX_RESULTS` lugares más cercanos. En zonas densas `meta.total` no pasa de esa cifra y `hasWebsite` filtra dentro de ese conjunto.
- **Google Places:** como máximo 20 resultados, sin paginación; `hasWebsite` filtra solo entre esos 20. No aporta empleados, email, redes sociales ni marca. Revisa sus términos antes de mostrar los datos.
- Los servidores públicos de Overpass y Nominatim son para desarrollo y poco tráfico. Para producción usa un proveedor gestionado o instancias propias y define un `USER_AGENT` propio.
- La caché y el límite de peticiones viven en memoria: no se comparten entre instancias.
- **No incluye autenticación.** Si la expones a internet, protégela con una pasarela, especialmente si usas un proveedor de pago.

## Atribución de datos

Si muestras los datos obtenidos con esta API, debes incluir la atribución que devuelve en `meta.attribution`.

- **OpenStreetMap:** datos © colaboradores de OpenStreetMap, bajo licencia [ODbL](https://www.openstreetmap.org/copyright).
- **Nominatim:** sujeto a su [política de uso](https://operations.osmfoundation.org/policies/nominatim/).
- **Wikidata:** datos bajo [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- **Geoapify:** "Powered by [Geoapify](https://www.geoapify.com/)", según sus [términos](https://www.geoapify.com/terms-and-conditions/).
- **Google Places:** sujeto a los [términos de Google Maps Platform](https://cloud.google.com/maps-platform/terms).
