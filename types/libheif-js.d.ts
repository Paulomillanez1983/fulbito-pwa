/**
 * libheif-js no publica tipos. Se declara aca lo minimo que usa `lib/heic.ts`.
 *
 * El paquete entrega su API por CommonJS, asi que al importarlo de forma dinamica aparece en
 * `default`. La forma real se normaliza en el codigo porque segun como lo envuelva el bundler
 * puede llegar tambien como funcion (la fabrica de emscripten) o como promesa.
 */
declare module "libheif-js/wasm-bundle" {
  const contenido: unknown;
  export default contenido;
}
