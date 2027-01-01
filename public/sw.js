/* Service Worker – ausschließlich für Benachrichtigungen (Timer und die
 * Erinnerung an die Vorbereitung).
 *
 * Bewusst OHNE fetch-Handler: Der Worker cacht nichts. Die App hatte schon
 * einmal das Problem, dass neues HTML auf alte JavaScript-Dateien traf und die
 * Seite leer blieb; ein cachender Worker wäre genau dieselbe Falle, nur
 * hartnäckiger. Ausgeliefert wird weiterhin allein über Netlify.
 *
 * Android erlaubt Benachrichtigungen aus einer Webseite nur über einen Service
 * Worker – der Notification-Konstruktor ist dort gesperrt. Deshalb existiert
 * diese Datei überhaupt.
 */

const geplant = new Map();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("message", event => {
  const data = event.data || {};

  if (data.type === "timer") {
    geplant.get(data.id)?.();   // nach dem Neuladen meldet die Seite denselben Timer erneut
    const wartezeit = data.at - Date.now();
    if (wartezeit <= 0) return zeigen(data);
    // waitUntil hält den Worker am Leben, solange das Versprechen offen ist.
    // Bei langen Zeiten kann das System ihn trotzdem beenden – dann greift die
    // Nachholprüfung in der Seite, sobald sie wieder sichtbar wird.
    event.waitUntil(new Promise(fertig => {
      const handle = setTimeout(() => { geplant.delete(data.id); zeigen(data); fertig(); }, wartezeit);
      geplant.set(data.id, () => { clearTimeout(handle); fertig(); });
    }));
  }

  if (data.type === "abbrechen") {
    geplant.get(data.id)?.();
    geplant.delete(data.id);
  }
});

function zeigen(data) {
  return self.registration.showNotification("Timer abgelaufen", {
    body: data.label,
    tag: "timer-" + data.id,
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 200, 400, 200, 600],
    icon: data.icon,
    badge: data.icon,
    silent: false,
  });
}

/* Erinnerung an die Vorbereitung, gesendet von netlify/functions/erinnerung.mjs. */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data.json(); } catch { /* leer */ }
  event.waitUntil(self.registration.showNotification(data.title || "Essensplan", {
    body: data.body || "Heute ist etwas vorzubereiten.",
    tag: "vorbereitung", icon: "icons/icon-192.png", badge: "icons/icon-192.png",
    data: { hash: "#/plan" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const hash = event.notification.data?.hash;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then(liste => {
      const offen = liste.find(c => "focus" in c);
      if (!offen) return self.clients.openWindow("/" + (hash || ""));
      if (hash) offen.postMessage({ type: "oeffnen", hash });
      return offen.focus();
    }));
});
