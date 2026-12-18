/**
 * Defensa CSRF de las mutaciones JSON: el Origin del navegador debe ser el de la
 * aplicación. Se compara con request.url y con el Host recibido (con el mismo
 * protocolo), porque `next dev` reescribe request.url a localhost aunque el
 * navegador use 127.0.0.1. Un sitio ajeno no puede fijar Host ni Origin.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (origin === url.origin) return true;
  const host = request.headers.get("host");
  return Boolean(host) && origin === `${url.protocol}//${host}`;
}
