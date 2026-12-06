import type { Request } from 'express';

/**
 * Extracts the normalized client IP address from an Express request,
 * accounting for proxy headers and IPv4-mapped IPv6 addresses.
 */
export function getClientIp(req: Request): string {
  const forwardedFor = req.headers['x-forwarded-for'];
  let rawIp = '';

  if (typeof forwardedFor === 'string' && forwardedFor.trim().length > 0) {
    rawIp = forwardedFor.split(',')[0].trim();
  } else if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    rawIp = forwardedFor[0].trim();
  } else if (typeof req.headers['x-real-ip'] === 'string') {
    rawIp = req.headers['x-real-ip'].trim();
  } else {
    rawIp = req.ip || req.socket.remoteAddress || 'unknown';
  }

  // Normalize IPv4-mapped IPv6 addresses (e.g., "::ffff:127.0.0.1" -> "127.0.0.1")
  if (rawIp.startsWith('::ffff:')) {
    return rawIp.slice(7);
  }

  return rawIp;
}
