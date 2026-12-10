<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import AppHeader from "./components/AppHeader.vue";
import AttributionFooter from "./components/AttributionFooter.vue";
import CompaniesPanel from "./components/CompaniesPanel.vue";
import MapPopup from "./components/MapPopup.vue";
import MapView, { type MapFit } from "./components/MapView.vue";
import PipelineView from "./components/PipelineView.vue";
import SearchPanel from "./components/SearchPanel.vue";
import { useCategories } from "./composables/useCategories";
import { useCompanies } from "./composables/useCompanies";
import { useGeolocation } from "./composables/useGeolocation";
import { useHealth } from "./composables/useHealth";
import { useLeads } from "./composables/useLeads";
import type { Coordinates } from "./domain/business";
import { filterCompanies } from "./domain/company";
import { DEFAULT_FILTERS, isValidAddress } from "./domain/filters";
import { searchBounds } from "./domain/geo";
import type { LeadStatus } from "./domain/leads";
import { toProspect } from "./domain/prospect";
import type { Selection } from "./domain/selection";
import {
  SPAIN,
  SPAIN_BOUNDS,
  zoneForViewport,
  type PointLocation,
  type Zone,
} from "./domain/zone";

type View = "companies" | "pipeline";

const { status, provider } = useHealth();
const categories = useCategories();
const leads = useLeads();
const companies = useCompanies();
const { locating, locationError, locate } = useGeolocation();

const view = ref<View>("companies");
const filters = ref({ ...DEFAULT_FILTERS });
const category = ref("");
const textFilter = ref("");
const statusFilter = ref<LeadStatus | "all">("all");
const selection = shallowRef<Selection | null>(null);
/** Esperando un clic en el mapa para elegir el punto de búsqueda. */
const picking = ref(false);
const fit = shallowRef<MapFit | null>(null);
const mapView = ref<InstanceType<typeof MapView>>();

/** Búsqueda por punto cuyo resultado aún no se ha encuadrado. */
let zoneToFit: Zone | null = null;
/** Zona a la que se ha movido el mapa desde «Mis leads», sin pedirla todavía. */
let unseenZone: Zone | null = null;
let fitId = 0;

const zone = computed(() => companies.request.value.zone);

const visibleCompanies = computed(() =>
  filterCompanies(
    companies.result.value?.companies ?? [],
    textFilter.value,
    categories.categoryName,
  ),
);

const companiesByKey = computed(
  () =>
    new Map(
      visibleCompanies.value.map((company) => [company.prospect.key, company]),
    ),
);

const securityByKey = computed(
  () =>
    new Map(
      visibleCompanies.value.map((company) => [
        company.prospect.key,
        company.cybersecurity.status,
      ]),
    ),
);

const mapItems = computed(() =>
  view.value === "companies"
    ? visibleCompanies.value.map((company) => company.prospect)
    : leads.leads.value.map((lead) => toProspect(lead.business, lead.radius)),
);

/** El punto y el radio solo se dibujan mientras se busca alrededor de un punto. */
const searchArea = computed(() => {
  const current = zone.value;
  if (view.value !== "companies" || current.kind !== "point") return null;
  const result = companies.result.value;
  // Con una dirección, el punto no se conoce hasta que responde la API.
  const center =
    "lat" in current.location
      ? current.location
      : result?.request.zone === current
        ? result.meta.location?.center
        : undefined;
  return center ? { center, radius: filters.value.radius } : null;
});

const attributions = computed(() => [
  ...new Set(
    [
      companies.result.value?.meta.attribution,
      ...leads.leads.value.map((lead) => lead.attribution),
    ].filter((attribution): attribution is string => Boolean(attribution)),
  ),
]);

/** Radio y atribución con los que guardar el negocio de un popup. */
function originOf(key: string) {
  const lead =
    view.value === "pipeline" ? leads.byKey.value.get(key) : undefined;
  return lead
    ? { radius: lead.radius, attribution: lead.attribution }
    : {
        radius: 0,
        attribution: companies.result.value?.meta.attribution ?? "",
      };
}

function frame(bounds: MapFit["bounds"]) {
  fit.value = { id: ++fitId, bounds };
}

/** Acción explícita del usuario: sustituye a lo que hubiera en pantalla. */
function show(next: Zone) {
  view.value = "companies";
  picking.value = false;
  selection.value = null;
  textFilter.value = "";
  unseenZone = null;
  zoneToFit = next.kind === "point" ? next : null;
  void companies.load({ zone: next, category: category.value });
}

function showAround(location: PointLocation) {
  show({ kind: "point", location, radius: filters.value.radius });
}

function showSpain() {
  filters.value = { ...filters.value, address: "" };
  frame(SPAIN_BOUNDS);
  show(SPAIN);
}

/** Sin dirección se busca en el punto ya marcado y, si no lo hay, en el centro del mapa. */
function search() {
  if (!isValidAddress(filters.value.address)) return;
  const address = filters.value.address.trim();
  if (address) {
    showAround({ address });
    return;
  }
  const current = zone.value;
  const point =
    current.kind === "point" && "lat" in current.location
      ? current.location
      : mapView.value?.getCenter();
  if (point) showAround(point);
}

/** Un punto elegido en el mapa sustituye a la dirección escrita. */
function searchAt(coordinates: Coordinates) {
  filters.value = { ...filters.value, address: "" };
  showAround(coordinates);
}

function followMap(bounds: [number, number, number, number]) {
  const next = zoneForViewport(...bounds);
  if (!next) return;
  zoneToFit = null;
  if (view.value === "companies") {
    companies.navigate({ zone: next, category: category.value });
  } else {
    unseenZone = next;
  }
}

function selectFromList(key: string) {
  // El mapa va a volar hasta la empresa: una recarga pendiente podría quitarla.
  if (view.value === "companies") companies.cancelNavigation();
  selection.value = { key, source: "list" };
}

watch(category, () => {
  void companies.load({ zone: zone.value, category: category.value });
});

watch(companies.result, (result) => {
  if (!result) return;
  if (
    view.value === "companies" &&
    selection.value &&
    !companiesByKey.value.has(selection.value.key)
  ) {
    selection.value = null;
  }
  const { location } = result.meta;
  if (location && result.request.zone === zoneToFit) {
    zoneToFit = null;
    frame(searchBounds(location.center, location.radius));
  }
});

watch(view, (current) => {
  selection.value = null;
  picking.value = false;
  if (current === "companies" && unseenZone) {
    companies.navigate({ zone: unseenZone, category: category.value });
    unseenZone = null;
  }
});

watch(status, (current) => {
  if (current === "online") void categories.load();
});

onMounted(() => {
  void categories.load();
  void companies.load({ zone: SPAIN, category: category.value });
});
</script>

<template>
  <div class="app">
    <AppHeader class="app__header" :status="status" :provider="provider" />
    <p v-if="leads.warning.value" class="app__warning" role="alert">
      {{ leads.warning.value }}
    </p>

    <main class="app__main">
      <div class="app__sidebar">
        <SearchPanel
          v-show="view === 'companies'"
          v-model="filters"
          :loading="companies.loading.value"
          :retry-in-seconds="companies.retryInSeconds.value"
          :locating="locating"
          :location-error="locationError"
          :picking="picking"
          :has-point="searchArea !== null"
          @search="search"
          @locate="locate(searchAt)"
          @toggle-pick="picking = !picking"
        />

        <nav class="view-tabs" aria-label="Vistas">
          <button
            type="button"
            class="view-tabs__tab"
            :class="{ 'view-tabs__tab--active': view === 'companies' }"
            :aria-pressed="view === 'companies'"
            @click="view = 'companies'"
          >
            Empresas
            <span class="view-tabs__count">{{
              companies.result.value?.companies.length ?? 0
            }}</span>
          </button>
          <button
            type="button"
            class="view-tabs__tab"
            :class="{ 'view-tabs__tab--active': view === 'pipeline' }"
            :aria-pressed="view === 'pipeline'"
            @click="view = 'pipeline'"
          >
            Mis leads
            <span class="view-tabs__count">{{ leads.leads.value.length }}</span>
          </button>
        </nav>

        <CompaniesPanel
          v-show="view === 'companies'"
          v-model:category="category"
          v-model:text-filter="textFilter"
          class="app__view"
          :result="companies.result.value"
          :companies="visibleCompanies"
          :zone="zone"
          :loading="companies.loading.value"
          :error="companies.error.value"
          :retry-in-seconds="companies.retryInSeconds.value"
          :selection="selection"
          @select="selectFromList"
          @retry="companies.load(companies.request.value)"
          @show-spain="showSpain"
        />
        <PipelineView
          v-show="view === 'pipeline'"
          v-model:status-filter="statusFilter"
          class="app__view"
          :selection="selection"
          @select="selectFromList"
        />
      </div>

      <div class="app__map">
        <MapView
          ref="mapView"
          :search-area="searchArea"
          :items="mapItems"
          :saved-keys="leads.savedKeys.value"
          :selection="selection"
          :fit="fit"
          :picking="picking"
          :security-by-key="view === 'companies' ? securityByKey : undefined"
          @pick="searchAt"
          @user-move-start="companies.hold"
          @user-move="followMap"
          @select="selection = { key: $event, source: 'map' }"
          @deselect="selection = null"
        >
          <template #popup="{ item }">
            <MapPopup
              :prospect="item"
              v-bind="originOf(item.key)"
              :company="
                view === 'companies' ? companiesByKey.get(item.key) : undefined
              "
            />
          </template>
        </MapView>
        <p
          v-if="view === 'companies' && companies.loading.value"
          class="app__loading"
          aria-hidden="true"
        >
          Cargando empresas…
        </p>
      </div>
    </main>

    <AttributionFooter class="app__footer" :attributions="attributions" />
  </div>
</template>
