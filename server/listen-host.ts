import type { RequestHandler } from 'express';

/**
 * Where the server listens. Production listens on every interface (the host's
 * proxy is the only way in). Development listens on loopback only, because
 * without CODE_HASH_KEY it has no access gate: on 0.0.0.0 anyone on the same
 * network could read and change the board. HOST overrides either, e.g.
 * HOST=0.0.0.0 to try the board from a phone on the same Wi-Fi.
 */
export function listenHost(env: NodeJS.ProcessEnv = process.env): {
  host: string;
  loopbackOnly: boolean;
} {
  const chosen = env.HOST?.trim() ?? '';
  const fallback = env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
  // An empty HOST counts as unset.
  const host = chosen === '' ? fallback : chosen;
  // Follows the address actually bound, not whether HOST was set: HOST set to
  // a loopback address still gets the Host check.
  return { host, loopbackOnly: LOOPBACK_NAMES.has(host.toLowerCase()) };
}

const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** The host name in a Host header, without its port. */
export function hostNameOf(header: string | undefined): string {
  const value = (header ?? '').trim().toLowerCase();
  if (value.startsWith('[')) return value.slice(0, value.indexOf(']') + 1);
  return value.split(':')[0] ?? '';
}

export function isLoopbackHost(header: string | undefined): boolean {
  const name = hostNameOf(header);
  return LOOPBACK_NAMES.has(name) || name.endsWith('.localhost');
}

/**
 * Refuses a request whose Host is not a loopback name. Binding to 127.0.0.1
 * keeps the network out, but a web page can still reach a loopback server by
 * rebinding its own domain to 127.0.0.1 (DNS rebinding); its requests then
 * carry that domain as Host, so checking Host closes it.
 */
export const loopbackHostOnly: RequestHandler = (req, res, next) => {
  if (isLoopbackHost(req.headers.host)) {
    next();
    return;
  }
  res.status(403).type('text/plain').send('Host not allowed');
};
