/**
 * Reads a property of an element of the page. A form answers to the names of
 * its fields before its own properties: with an `<input name="parentElement">`
 * in it, going up from the form leads back into it, without end.
 */
export const read = <K extends keyof Element>(
  el: Element,
  key: K,
): Element[K] => Reflect.get(Element.prototype, key, el);

export const parentOf = (el: Element) => read(el, "parentElement");

export const rectOf = (el: Element) =>
  read(el, "getBoundingClientRect").call(el);

export const attributeOf = (el: Element, name: string) =>
  read(el, "getAttribute").call(el, name);
