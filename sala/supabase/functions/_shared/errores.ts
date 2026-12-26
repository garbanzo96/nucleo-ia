// Se muestran los errores que escribe la sala (Error simple, en español, sin claves ni datos internos).
// Los de librerías, red o base de datos traen su propia clase y quedan ocultos tras el mensaje general.
export const mensajeVisible = (err: unknown, otro: string) => {
  if (err instanceof DOMException && err.name === 'TimeoutError') return 'La fuente o el servicio tardó demasiado en responder. Intenta de nuevo.';
  return err instanceof Error && err.constructor === Error && err.message ? err.message : otro;
};
