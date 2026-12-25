// Servidor de BeerCounter (Cloudflare Pages Functions + D1, con el enlace "DB").
// La web llama a POST /api/<accion> con { sala, device, ... }:
//   sala   = huella del nombre y la contraseña de la sala
//   device = clave aleatoria de cada móvil; nunca se devuelve a los demás

const MAX_PERSONAS = 30;
const DIA = 24 * 3600e3;

class Fallo extends Error {
  constructor(codigo, status = 400) { super(codigo); this.status = status; }
}

function responder(datos, status = 200) {
  return new Response(JSON.stringify(datos), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}

function entero(v, min, max) {
  if (!Number.isInteger(v) || v < min || v > max) throw new Fallo("datos");
  return v;
}

function nombreDe(v) {
  const n = String(v ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!n || n.length > 20) throw new Fallo("datos");
  return n;
}

const duplicado = (e) => /UNIQUE constraint/i.test(String(e && e.message));

// Quién es este móvil en la sala. Si otro ha ocupado su sitio, "fuera".
async function yo(db, d) {
  const p = await db.prepare(
    "SELECT p.id, p.nombre, s.size, s.version FROM persona p JOIN sala s ON s.id = p.sala WHERE p.sala = ? AND p.device = ?"
  ).bind(d.sala, d.device).first();
  if (!p) throw new Fallo("fuera", 403);
  return p;
}

// Cada cambio sube la versión de la sala: así los demás móviles saben si hay algo nuevo sin releerlo todo.
const subirVersion = (db, sala) => db.prepare("UPDATE sala SET version = version + 1 WHERE id = ?").bind(sala);

const acciones = {
  async crear(db, d) {
    const size = entero(d.size, 2, MAX_PERSONAS), nombre = nombreDe(d.nombre);
    try {
      await db.batch([
        db.prepare("INSERT INTO sala (id, size, creada) VALUES (?, ?, ?)").bind(d.sala, size, Date.now()),
        db.prepare("INSERT INTO persona (sala, nombre, clave, device) VALUES (?, ?, ?, ?)").bind(d.sala, nombre, nombre.toLowerCase(), d.device)
      ]);
    } catch (e) {
      if (duplicado(e)) throw new Fallo("sala_existe", 409);
      throw e;
    }
    return { yo: nombre };
  },

  // Lo único que se ve antes de entrar: si hay sitio y los nombres.
  async mirar(db, d) {
    const [s, p] = await db.batch([
      db.prepare("SELECT size FROM sala WHERE id = ?").bind(d.sala),
      db.prepare("SELECT nombre, device = ? AS yo FROM persona WHERE sala = ? ORDER BY id").bind(d.device, d.sala)
    ]);
    if (!s.results.length) throw new Fallo("sala_no_existe", 404);
    const mio = p.results.find((x) => x.yo);
    return { size: s.results[0].size, yo: mio ? mio.nombre : null, personas: p.results.map((x) => x.nombre) };
  },

  // La comprobación de plazas va dentro del propio INSERT: dos a la vez no pueden ocupar la última.
  async nuevo(db, d) {
    const nombre = nombreDe(d.nombre);
    let r;
    try {
      r = await db.prepare(
        "INSERT INTO persona (sala, nombre, clave, device) SELECT s.id, ?, ?, ? FROM sala s WHERE s.id = ? AND (SELECT count(*) FROM persona WHERE sala = s.id) < s.size"
      ).bind(nombre, nombre.toLowerCase(), d.device, d.sala).run();
    } catch (e) {
      if (!duplicado(e)) throw e;
      const p = await db.prepare("SELECT nombre FROM persona WHERE sala = ? AND device = ?").bind(d.sala, d.device).first();
      if (p) return { yo: p.nombre };
      throw new Fallo("nombre_ocupado", 409);
    }
    if (!r.meta.changes) throw new Fallo("sala_llena", 409);
    await subirVersion(db, d.sala).run();
    return { yo: nombre };
  },

  // Plaza de emergencia: funciona con la sala llena porque no suma a nadie.
  // Cambia el móvil de esa persona, deja fuera al antiguo y avisa al grupo.
  async recuperar(db, d) {
    const p = await db.prepare("SELECT id, nombre, device FROM persona WHERE sala = ? AND clave = ?")
      .bind(d.sala, nombreDe(d.nombre).toLowerCase()).first();
    if (!p) throw new Fallo("persona_no_existe", 404);
    if (p.device === d.device) return { yo: p.nombre };
    try {
      await db.batch([
        db.prepare("UPDATE persona SET device = ? WHERE id = ?").bind(d.device, p.id),
        db.prepare("INSERT INTO aviso (sala, nombre, at) VALUES (?, ?, ?)").bind(d.sala, p.nombre, Date.now()),
        db.prepare("DELETE FROM atajo WHERE persona = ?").bind(p.id), // El botón rápido del móvil antiguo deja de valer.
        subirVersion(db, d.sala)
      ]);
    } catch (e) {
      if (duplicado(e)) throw new Fallo("ya_dentro", 409);
      throw e;
    }
    return { yo: p.nombre };
  },

  // Todo lo que pinta la sala. desde = inicio del periodo; noche = inicio de esta noche.
  // v = versión que ya tiene la web: si no ha cambiado nada, se responde sin releer las cervezas.
  async estado(db, d) {
    const p = await yo(db, d);
    if (d.v === p.version) return { igual: true };
    const desde = entero(d.desde, 0, 1e14), noche = entero(d.noche, 0, 1e14);
    const [personas, ultima, aviso] = await db.batch([
      db.prepare("SELECT p.nombre, count(c.id) AS n, coalesce(sum(c.ml), 0) AS ml FROM persona p LEFT JOIN cerveza c ON c.persona = p.id AND c.at >= ? WHERE p.sala = ? GROUP BY p.id ORDER BY p.id").bind(desde, d.sala),
      db.prepare("SELECT id, ml, at FROM cerveza WHERE persona = ? AND at >= ? ORDER BY at DESC LIMIT 1").bind(p.id, noche),
      db.prepare("SELECT nombre, at FROM aviso WHERE sala = ? AND at > ? ORDER BY at DESC LIMIT 1").bind(d.sala, Date.now() - DIA)
    ]);
    return {
      v: p.version, size: p.size, yo: p.nombre, personas: personas.results,
      ultima: ultima.results[0] || null, aviso: aviso.results[0] || null
    };
  },

  // El id lo pone la web: si la conexión falla y se reintenta, la cerveza no cuenta dos veces.
  async sumar(db, d) {
    const ml = entero(d.ml, 50, 3000);
    if (!/^[0-9a-f]{32}$/.test(d.id)) throw new Fallo("datos");
    const p = await yo(db, d);
    await db.batch([
      db.prepare("INSERT INTO cerveza (id, persona, ml, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING").bind(d.id, p.id, ml, Date.now()),
      subirVersion(db, d.sala)
    ]);
    return {};
  },

  // Solo se puede quitar una cerveza propia.
  async quitar(db, d) {
    const p = await yo(db, d);
    await db.batch([
      db.prepare("DELETE FROM cerveza WHERE id = ? AND persona = ?").bind(String(d.id), p.id),
      subirVersion(db, d.sala)
    ]);
    return {};
  },

  // Clave del botón rápido. Siempre la misma, salvo que se pida renovarla.
  async atajo(db, d) {
    const p = await yo(db, d);
    const clave = crypto.randomUUID().replaceAll("-", "");
    await db.prepare("INSERT INTO atajo (clave, persona) VALUES (?, ?) ON CONFLICT (persona) DO " + (d.renovar === true ? "UPDATE SET clave = excluded.clave" : "NOTHING")).bind(clave, p.id).run();
    return db.prepare("SELECT clave FROM atajo WHERE persona = ?").bind(p.id).first();
  },

  async ampliar(db, d) {
    await yo(db, d);
    await db.prepare("UPDATE sala SET size = size + 1, version = version + 1 WHERE id = ? AND size < ?").bind(d.sala, MAX_PERSONAS).run();
    return {};
  }
};

export async function onRequestPost({ request, env, params }) {
  try {
    if (!Object.hasOwn(acciones, params.accion)) throw new Fallo("accion", 404);
    const d = await request.json().catch(() => null);
    if (!d || !/^[0-9a-f]{64}$/.test(d.sala) || !/^[0-9a-f]{32}$/.test(d.device)) throw new Fallo("datos");
    return responder(await acciones[params.accion](env.DB, d));
  } catch (e) {
    if (e instanceof Fallo) return responder({ error: e.message }, e.status);
    console.error(e);
    return responder({ error: "servidor" }, 500);
  }
}
