// Bump VERSION on every deploy so phones pick up the new files.
const VERSION = "gastos-v30";
const FILES = ["./", "index.html", "style.css", "app.js", "ui.js", "comun.js", "almacen.js", "cargar.js", "ajustes.js", "metas.js", "nube.js", "push.js",
  "calculos.js", "tarjetas.js", "viajes.js", "comentarios.js", "resumen.js", "cuenta.js", "copia.js", "bloqueo.js", "ticket.js", "respaldo.js", "formulario.js",
  "plata.js", "cuentas.js", "plan.js", "compras.js", "lineas.js", "logic.js", "bandeja.js", "avisos.js", "sync.js", "demo.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png",
  "fonts/geist.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});

// Every push has to show something, even an unreadable one: iPhone cancels the permission of apps that stay silent.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch {}
  const ruta = ["revisar", "compartido", "ajustes", "resumen", "plan"].includes(d.ruta) ? d.ruta : "inicio";
  e.waitUntil(self.registration.showNotification("Gastos", { body: typeof d.texto === "string" ? d.texto : "Hay novedades.", icon: "icon-192.png", data: { ruta }, lang: "es-AR" }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const ruta = e.notification.data?.ruta ?? "inicio";
  e.waitUntil((async () => {
    const abierta = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find(c => c.url.startsWith(self.registration.scope));
    if (!abierta) return self.clients.openWindow(`./#${ruta}`);
    abierta.postMessage({ ruta });
    return abierta.focus();
  })());
});
