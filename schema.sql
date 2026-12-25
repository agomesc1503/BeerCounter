-- BeerCounter: tablas para Cloudflare D1.
-- Se ejecuta una sola vez, en la consola de la base de datos. Repetirlo no borra nada.
-- Las fechas van en milisegundos. La contraseña de la sala no se guarda: solo una huella.

CREATE TABLE IF NOT EXISTS sala (
  id      TEXT PRIMARY KEY,
  size    INTEGER NOT NULL CHECK (size BETWEEN 2 AND 30),
  version INTEGER NOT NULL DEFAULT 1,
  creada  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS persona (
  id     INTEGER PRIMARY KEY,
  sala   TEXT NOT NULL REFERENCES sala(id),
  nombre TEXT NOT NULL,
  clave  TEXT NOT NULL,
  device TEXT NOT NULL,
  UNIQUE (sala, clave),
  UNIQUE (sala, device)
);

CREATE TABLE IF NOT EXISTS cerveza (
  id      TEXT PRIMARY KEY,
  persona INTEGER NOT NULL REFERENCES persona(id),
  ml      INTEGER NOT NULL CHECK (ml BETWEEN 50 AND 3000),
  at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS cerveza_persona_at ON cerveza (persona, at, ml);

CREATE TABLE IF NOT EXISTS aviso (
  id     INTEGER PRIMARY KEY,
  sala   TEXT NOT NULL REFERENCES sala(id),
  nombre TEXT NOT NULL,
  at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS aviso_sala_at ON aviso (sala, at);

-- Clave del botón rápido de cada persona. Solo sirve para sumar.
CREATE TABLE IF NOT EXISTS atajo (
  clave   TEXT PRIMARY KEY,
  persona INTEGER NOT NULL UNIQUE REFERENCES persona(id)
);
