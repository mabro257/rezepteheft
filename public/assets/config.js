/* Zugang zum Supabase-Projekt für den gemeinsamen Essensplan.
   Beide Werte sind öffentlich: Den Schutz übernehmen Anmeldung und
   Zugriffsregeln (supabase/schema.sql). Hier niemals einen geheimen Schlüssel
   ("sb_secret_…" oder "service_role") eintragen.
   push: öffentlicher Schlüssel für Erinnerungen, leer = keine Erinnerungen
   (werkzeuge/erinnerung-einrichten.mjs).
   Solange url leer ist, gibt es in der App keine Anmeldung. */
window.KONTO = { url: "https://qipxisdlccnzphpjwrji.supabase.co", key: "sb_publishable_mPLwG95s_sjkY00kfW6Idg_GfnfuVxI", push: "" };
