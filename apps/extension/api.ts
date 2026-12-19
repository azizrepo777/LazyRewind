// Both browsers expose the standard Promise API, under different globals.
declare const browser: typeof chrome | undefined;
export function extension(): typeof chrome {
  return typeof browser !== "undefined" ? browser : chrome;
}
