// Genera las claves para los avisos al teléfono. Uso: node supabase/claves-avisos.mjs
// No se guardan en ningún lado: copialas en los secretos de Supabase. Ver el paso 7 de LEEME.md.
const b64 = b => Buffer.from(b).toString("base64url");
const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
console.log(`VAPID_PUBLIC_KEY=${b64(await crypto.subtle.exportKey("raw", par.publicKey))}`);
console.log(`VAPID_PRIVATE_KEY=${(await crypto.subtle.exportKey("jwk", par.privateKey)).d}`);
