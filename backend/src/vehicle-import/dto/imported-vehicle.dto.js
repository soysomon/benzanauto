/** Datos ya extraídos de una publicación externa; nunca contiene imágenes ni HTML. */
export function createImportedVehicle(input) {
  return {
    source: 'supercarros',
    externalId: String(input.externalId ?? '').trim(),
    sourceUrl: String(input.sourceUrl ?? '').trim(),
    title: String(input.title ?? '').trim(),
    price: input.price,
    currency: input.currency,
    attributes: input.attributes ?? {},
    features: input.features ?? [],
    description: String(input.description ?? '').trim(),
    dealer: String(input.dealer ?? '').trim(),
  }
}
