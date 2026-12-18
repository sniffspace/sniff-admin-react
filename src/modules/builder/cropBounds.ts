export interface CropSettings { ratio:number; zoom:number; x:number; y:number }

export const originalCrop:CropSettings = {ratio:0, zoom:100, x:50, y:50};

/**
 * Calculates the source rectangle for both the visual preview and the saved copy.
 *
 * @param width - Decoded width of the upright picture in pixels.
 * @param height - Decoded height in pixels.
 * @param settings - Selected aspect ratio, zoom and position percentages.
 * @returns A rectangle wholly inside the image, or null before it has loaded.
 */
export function cropBounds(width:number, height:number, settings:CropSettings) {
  if (!(width > 0 && height > 0) || ![width,height,...Object.values(settings)].every(Number.isFinite)) return null;
  const aspect = settings.ratio > 0 ? settings.ratio : width/height;
  const zoom = Math.max(100,Math.min(settings.zoom,400))/100;
  const w = Math.max(1,Math.round(Math.min(width,height*aspect)/zoom));
  const h = Math.max(1,Math.round(Math.min(height,width/aspect)/zoom));
  const x = Math.round((width-w)*Math.min(100,Math.max(0,settings.x))/100);
  const y = Math.round((height-h)*Math.min(100,Math.max(0,settings.y))/100);
  return {x,y,w,h};
}
