import type { Cybersecurity } from '../../domain/cybersecurity.js';

export interface InspectionTarget {
  website: string;
  email: string;
}

export interface CybersecurityInspector {
  /**
   * Un resultado por empresa, en el mismo orden. No falla: lo que no puede comprobar es `unknown`.
   * Con `interactive` hay alguien esperando ante la pantalla y el plazo es más corto.
   */
  inspect(targets: InspectionTarget[], options?: { interactive?: boolean }): Promise<Cybersecurity[]>;
}
