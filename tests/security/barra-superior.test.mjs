import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/**
 * Lee un archivo del repo, SIEMPRE con fin de linea LF.
 *
 * git deja el working copy en CRLF en Windows, y una expresion regular que busca el final de una
 * sentencia (`;\n`) no encuentra nada en un archivo con `;\r\n`. Con la normalizacion el veredicto
 * es el mismo en Windows y en Linux.
 */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA BARRA DE ARRIBA, EN UNA SOLA FILA

  La barra es un grid de TRES columnas -marca, accesos y la campanita del admin- y la campanita
  tiene `grid-column: 3` escrito a mano. Se probo meter el acceso a Tiendas como un cuarto hijo y
  la barra se abrio en DOS filas: medido con la hoja real a 384 px de ancho, paso de 72 a 122 px de
  alto y la marca y los accesos quedaron superpuestos 130 px. La causa no era el ancho, era la
  cantidad de columnas, y por eso esconder el nombre de la app no arreglaba nada.

  Estas pruebas fijan la forma que si entra: el acceso va DENTRO del grupo, los controles miden
  todos lo mismo en la barra angosta, y el nombre de la app se va solo donde no entra.
*/
describe("la barra de arriba entra en un telefono", () => {
  const css = read("app/globals.css");
  const nav = read("components/game-navigation.tsx");
  const arena = read("components/arena-experience.tsx");
  const menu = read("components/user-menu.tsx");
  const boton = read("components/topbar-store-access.tsx");

  it("el grid de la barra tiene tres columnas, y sigue teniendo tres hijos", () => {
    assert.match(css, /grid-template-columns: minmax\(0, 1fr\) auto auto !important;/);
    assert.match(
      css,
      /\.game-topbar \.admin-realtime--topbar \{\s*\n\s*position: relative !important;[\s\S]{0,400}grid-column: 3 !important;/
    );
    // La barra tiene UN hueco para los accesos. Si alguien le agrega el hueco de `actions` que se
    // probo y se revirtio, el grid vuelve a abrir una segunda fila.
    assert.match(nav, /userMenu: ReactNode;/);
    assert.doesNotMatch(nav, /actions\?: ReactNode;/);
  });

  it("el acceso a Tiendas es un hijo del grupo, no un cuarto hijo del grid", () => {
    assert.match(menu, /<TopbarStoreAccess/);
    assert.match(nav, /<header className="game-topbar">[\s\S]{0,400}\{userMenu\}[\s\S]{0,200}\{adminNotifications\}[\s\S]{0,40}<\/header>/);
  });

  it("en la barra angosta la marca queda como logo y linea de estado", () => {
    // El wordmark pide 98,3 px y a 390 de ancho su columna se queda en 72: se partia en dos lineas.
    assert.match(
      css,
      /@media \(max-width: 430px\) \{\s*\n\s*\.game-topbar \.game-brand strong \{\s*\n\s*display: none !important;/
    );
    // El estado NO se esconde con el nombre: dice si lo que se ve son datos reales o de muestra.
    assert.doesNotMatch(
      css,
      /@media \(max-width: 430px\) \{\s*\n\s*\.game-topbar \.game-brand small \{\s*\n\s*display: none/
    );
  });

  it("los accesos miden todos lo mismo, y el avatar sigue siendo un circulo", () => {
    assert.match(css, /flex: 0 0 40px !important;\s*\n\s*width: 40px !important;/);
    // El avatar queda afuera de la regla del radio: `border-radius: 50%` con `corner-shape:
    // squircle` deja de ser un circulo y pasa a ser una superelipse.
    assert.doesNotMatch(css, /\.game-topbar \.top-user-avatar,\s*\n\s*\.game-topbar \.admin-realtime--topbar \.admin-realtime__button \{\s*\n\s*border-radius/);
  });

  it("el acceso se marca cuando se esta adentro de Tiendas", () => {
    // Tiendas no tiene pestaña propia: la barra de abajo sigue resaltando Inicio, y sin esta marca
    // parecia que la app se habia perdido.
    assert.match(boton, /aria-current=\{storesActive \? "page" : undefined\}/);
    assert.match(arena, /storesActive=\{active === "stores"\}/);
    assert.match(css, /\.game-topbar__acceso\[aria-current="page"\] \{/);
  });

  it("el boton viejo de 'Mi tienda' ya no esta", () => {
    assert.doesNotMatch(css, /\.top-my-store-button \{/);
    assert.doesNotMatch(menu, /MyStoreButton/);
    assert.doesNotMatch(nav, /MyStoreButton/);
  });
});
