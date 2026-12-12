/**
 * Réduit une photo prise au téléphone (plusieurs Mo) à un JPEG d'environ
 * 100–300 Ko, assez léger pour se synchroniser tout en restant lisible au zoom.
 */
export async function photoReduite(fichier: File, cote = 1800): Promise<string> {
  const image = await createImageBitmap(fichier)
  const echelle = Math.min(1, cote / Math.max(image.width, image.height))
  const toile = document.createElement('canvas')
  toile.width = Math.round(image.width * echelle)
  toile.height = Math.round(image.height * echelle)
  const ctx = toile.getContext('2d')!
  // Fond blanc : un PNG transparent (logo) ne doit pas virer au noir en JPEG.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, toile.width, toile.height)
  ctx.drawImage(image, 0, 0, toile.width, toile.height)
  image.close()
  return toile.toDataURL('image/jpeg', 0.82)
}
