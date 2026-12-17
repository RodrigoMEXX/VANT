import { timingSafeEqual } from 'node:crypto';

// The web ingress overwrites both headers and attests only HTTPS. A configured origin,
// an IP trust setting or a client-supplied forwarding header alone cannot establish TLS.
export function healthTransport(token) {
  const proof = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? Buffer.from(token, 'hex') : null;
  return req => {
    if (req.socket.encrypted === true) return true;
    if (!proof || req.headers['x-forwarded-proto'] !== 'https') return false;
    const claimed = req.headers['x-vant-https-proxy'];
    return typeof claimed === 'string' && /^[a-f0-9]{64}$/.test(claimed) &&
      timingSafeEqual(proof, Buffer.from(claimed, 'hex'));
  };
}
