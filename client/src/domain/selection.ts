/** El origen decide la reacción: desde la lista se mueve el mapa; desde el mapa se desplaza la lista. */
export interface Selection {
  key: string;
  source: 'list' | 'map';
}
