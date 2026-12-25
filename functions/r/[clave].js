// Botón rápido: POST /r/<clave>?ml=330 suma una cerveza sin abrir la app (Atajos en iPhone, por ejemplo).
// La clave solo sirve para sumar. Con GET no se suma nada: así una vista previa del enlace no cuenta como cerveza.

const ESPERA = 5000; // Dos toques seguidos cuentan como uno.

const texto = (t, status = 200) => new Response(t, {
  status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequest({ request, env, params }) {
  if (request.method !== "POST") return texto("Este enlace es para el botón rápido. En el atajo, cambia el método a POST.", 405);
  const ml = Number(new URL(request.url).searchParams.get("ml"));
  if (!/^[0-9a-f]{32}$/.test(params.clave) || !Number.isInteger(ml) || ml < 50 || ml > 3000) return texto("El enlace no es correcto. Cópialo otra vez desde la app.", 400);
  try {
    const p = await env.DB.prepare("SELECT p.id, p.sala FROM atajo a JOIN persona p ON p.id = a.persona WHERE a.clave = ?").bind(params.clave).first();
    if (!p) return texto("Este botón ya no vale. Copia un enlace nuevo desde la app.", 403);
    const ahora = Date.now();
    const r = await env.DB.prepare(
      "INSERT INTO cerveza (id, persona, ml, at) SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM cerveza WHERE persona = ? AND at > ?)"
    ).bind(crypto.randomUUID().replaceAll("-", ""), p.id, ml, ahora, p.id, ahora - ESPERA).run();
    if (!r.meta.changes) return texto("Esa ya estaba sumada.");
    await env.DB.prepare("UPDATE sala SET version = version + 1 WHERE id = ?").bind(p.sala).run();
    const c = await env.DB.prepare("SELECT count(*) AS n FROM cerveza WHERE persona = ? AND at > ?").bind(p.id, ahora - 12 * 3600e3).first();
    return texto(`🍺 ${ml} ml sumados. Llevas ${c.n} en las últimas 12 horas.`);
  } catch (e) {
    console.error(e);
    return texto("No se pudo sumar. Inténtalo otra vez.", 500);
  }
}
