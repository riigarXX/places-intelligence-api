import { onMounted, onScopeDispose, ref } from 'vue';
import { fetchHealth } from '../api/client';

export type HealthStatus = 'checking' | 'online' | 'offline';

const INTERVAL_MS = 30_000;
const TIMEOUT_MS = 5_000;

export function useHealth() {
  const status = ref<HealthStatus>('checking');
  const provider = ref<string | null>(null);
  let timer: ReturnType<typeof setInterval> | undefined;

  async function check() {
    try {
      const health = await fetchHealth(AbortSignal.timeout(TIMEOUT_MS));
      status.value = 'online';
      provider.value = health.provider;
    } catch {
      status.value = 'offline';
      provider.value = null;
    }
  }

  onMounted(() => {
    void check();
    timer = setInterval(() => void check(), INTERVAL_MS);
  });
  onScopeDispose(() => clearInterval(timer));

  return { status, provider };
}
