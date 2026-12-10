# Prospect Radar

Aplicación web para **encontrar futuros clientes** entre los negocios locales de una zona. Muestra sobre un mapa los negocios que devuelve la [Places Intelligence API](../README.md), que está en la raíz de este repositorio, puntúa cuáles son mejor oportunidad comercial y permite hacerles seguimiento.

Vue 3 · TypeScript · Vite · MapLibre GL JS · Vitest. Mapa base de [OpenFreeMap](https://openfreemap.org/), sin claves de API.

## Puesta en marcha

Requisitos: **Node.js 22.12 o superior** (probado con Node 24) y npm.

### 1. Arrancar la API

En la raíz del repositorio:

```bash
npm install
npm run data:download -- espana   # solo la primera vez
npm run dev                       # http://localhost:3000
```

La API debe admitir `bbox`, `lat`/`lng`, `address` y `radius` en `/api/v1/national`. Si el servidor ya estaba arrancado con una versión anterior, reinícialo; si no, fallará al mover el mapa o al buscar.

### 2. Arrancar la aplicación

En la carpeta `client`:

```bash
npm install
npm run dev                       # http://localhost:5173
```

El servidor de desarrollo reenvía `/api` y `/health` a `http://localhost:3000`. Para usar otra dirección, copia `.env.example` a `.env` y cambia `API_PROXY_TARGET`.

## Funciones

La pestaña «Empresas» muestra, sobre el mapa y en una lista, las empresas de la zona que estés mirando (`GET /api/v1/national`, hasta 300 por petición).

### Qué zona se muestra

- **Toda España**: al abrir la aplicación, las 300 empresas principales del país con el mapa encuadrado en la península y Baleares.
- **Zona visible**: al acercar, alejar o desplazar el mapa se piden las empresas de lo que se ve, 0,6 s después de que se detenga. Si alejas hasta que cabe toda la península, vuelven las 300 nacionales. Solo cuentan los movimientos hechos por ti: seleccionar una empresa, encuadrar una búsqueda o redimensionar la ventana no recargan nada.
- **Alrededor de un punto**, con un **radio** de 50 m a 5 km: escribe una calle o dirección y pulsa «Buscar empresas» (no se busca mientras escribes), usa «Usar mi ubicación», o pulsa «Elegir en el mapa» y haz clic donde quieras. El punto marcado se puede arrastrar. Sin dirección ni punto, «Buscar empresas» usa el centro del mapa. Si después mueves el mapa, se pasa a la zona visible.
- El botón **Toda España**, junto al filtro de categoría, vuelve al listado nacional desde cualquier otra zona.

Mientras llega una zona nueva siguen a la vista los datos anteriores. Una zona que no se ha consultado antes puede tardar unos segundos por las consultas DNS, y la primera carga nacional, hasta un minuto. Si alguna empresa aparece «Sin comprobar», suele completarse al repetir la búsqueda. La API limita las peticiones por minuto: si se supera, la aplicación espera y pide entonces la última zona.

### Lista y mapa

- Cada empresa muestra la ficha completa: puesto, nombre, categoría, dirección, provincia, teléfono, email, web, redes sociales y ciberseguridad. El contador indica cuántas se muestran del total de España, de la zona visible o del entorno de la dirección.
- El apartado **Ciberseguridad** muestra los proveedores detectados y su tipo (Correo seguro, Protección web o Monitorización DMARC), con la evidencia al pasar el ratón. «No detectado» significa que la comprobación no ha encontrado ninguno, no que la empresa carezca de protección; «No se pudo comprobar», que no hay resultado.
- En el mapa, el color de cada marcador indica la ciberseguridad: azul **Detectado**, naranja **No detectado** y gris hueco **Sin comprobar**. La leyenda «Ciberseguridad (según DNS)» cuenta las empresas visibles (tras el filtro de texto) en cada estado, y la ficha emergente muestra la provincia y los proveedores. Los leads guardados aparecen cuadrados con contorno violeta. La selección está sincronizada entre mapa y lista.
- El filtro por **categoría** vuelve a pedir la zona actual a la API; el filtro de **texto** (nombre, dirección, provincia, categoría o proveedor de ciberseguridad) actúa solo sobre lo ya recibido.
- **Exportación a CSV** de las empresas visibles, con provincia, ciberseguridad y una columna por red social.

Si la API no tiene datos nacionales, la aplicación indica el comando para descargarlos.

### Puntuación de oportunidad

Cada lead recibe una **puntuación de 0 a 100**, visible en «Mis leads» y en su ficha del mapa:

| Señal | Puntos |
|---|---|
| Sin web registrada (se le puede vender web o presencia digital) | 50 |
| Tiene teléfono | 20 |
| Tiene email | 15 |
| Cercanía, proporcional al radio buscado (solo leads guardados con la antigua búsqueda cercana, que tienen distancia) | 0-15 |

Nivel **alto** desde 70, **medio** desde 40 y **bajo** por debajo. «Sin web» significa que la fuente de datos no tiene ninguna registrada: conviene comprobarlo antes de contactar.

### Seguimiento de leads

- Guarda negocios como leads con estado **Nuevo, Contactado, Interesado, Cliente o Descartado** y notas libres.
- Vista «Mis leads» con recuento por estado; en ella el mapa muestra tus leads, coloreados por oportunidad. Los leads guardados se distinguen también en la lista de empresas.
- La provincia, las redes sociales y la ciberseguridad no se guardan con el lead.
- **Exportación a CSV** (leads, o las empresas visibles), lista para Excel: UTF-8 con BOM, separador `;` y protección contra inyección de fórmulas. Por esa protección, los textos que empiezan por `=`, `+`, `-` o `@` (como los teléfonos con prefijo) llevan un apóstrofo delante.

Los leads se guardan **solo en el navegador** (`localStorage`): no se sincronizan entre equipos y se pierden si borras los datos del sitio. Exporta a CSV para tener copia.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` | Comprueba los tipos y compila a `dist/`. |
| `npm run preview` | Sirve la versión compilada, con el mismo reenvío a la API. |
| `npm test` | Tests unitarios. |
| `npm run typecheck` | Solo la comprobación de tipos. |

En producción, sirve `dist/` detrás de un proxy que reenvíe `/api` y `/health` a la API.

## Estructura

```text
src/
  api/            cliente HTTP y validación de respuestas
  domain/         lógica pura: zonas del mapa, puntuación, leads, CSV, enlaces seguros, geometría
  composables/    estado de Vue: empresas, leads, categorías, estado de la API
  components/     interfaz
  config/         mapa base y colores
  styles/         estilos (punto de entrada: index.css)
tests/            tests unitarios
```

- **Mapa base** (claro u oscuro) y colores del círculo: `src/config/map.ts`.
- **Colores de marcadores** y estados: `src/config/tiers.ts`.

## Datos, atribución y privacidad

La atribución que devuelve la API (`meta.attribution`) se muestra siempre al pie, junto con la del mapa base: es obligatoria por la licencia de los datos y no debe quitarse. Antes de contactar con un negocio, ten en cuenta la normativa de protección de datos y de comunicaciones comerciales que te aplique.
