// Scope identities to one host. The public key identifies the returning
// player even when PeerServer assigns the next connection a different ID.
const curve = { name: 'ECDSA', namedCurve: 'P-256' };
const signature = { name: 'ECDSA', hash: 'SHA-256' };
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
const message = text => new TextEncoder().encode('mosaic/v1/' + text);

export async function fingerprint(publicKey) {
  const hash = await crypto.subtle.digest('SHA-256', decode(publicKey));
  return Array.from(new Uint8Array(hash, 0, 6), n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export async function identity(scope, renew = false) {
  const store = 'mosaic.identity.' + scope;
  let data = !renew && JSON.parse(localStorage.getItem(store));
  if (!data) {
    const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']);
    data = {
      publicKey: encode(await crypto.subtle.exportKey('raw', pair.publicKey)),
      key: await crypto.subtle.exportKey('jwk', pair.privateKey),
    };
    localStorage.setItem(store, JSON.stringify(data));
  }
  const privateKey = await crypto.subtle.importKey('jwk', data.key, curve, false, ['sign']);
  return {
    publicKey: data.publicKey,
    code: await fingerprint(data.publicKey),
    async sign(text) { return encode(await crypto.subtle.sign(signature, privateKey, message(text))); },
  };
}

export async function verify(publicKey, text, proof) {
  const key = await crypto.subtle.importKey('raw', decode(publicKey), curve, false, ['verify']);
  return crypto.subtle.verify(signature, key, decode(proof), message(text));
}
