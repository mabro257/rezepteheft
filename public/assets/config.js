/* Zugang zum Supabase-Projekt für den gemeinsamen Essensplan.
   Beide Werte sind öffentlich: Den Schutz übernehmen Anmeldung und
   Zugriffsregeln (supabase/schema.sql). Hier niemals einen geheimen Schlüssel
   ("sb_secret_…" oder "service_role") eintragen.
   Solange url leer ist, gibt es in der App keine Anmeldung. */
window.KONTO = { url: "", key: "" };
