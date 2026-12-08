import type { ExpressionSpecification } from 'maplibre-gl';

// Mercator ground scale for the Ryokuentoshi region (512 CSS-pixel world at zoom 0).
const REFERENCE_ZOOM = 16;
const METRES_PER_PIXEL = 40_075_016.686 * Math.cos(35.44 * Math.PI / 180) / (512 * 2 ** REFERENCE_ZOOM);

export function groundMetresToPixels(metres: number, zoom = REFERENCE_ZOOM) {
  return metres / METRES_PER_PIXEL * 2 ** (zoom - REFERENCE_ZOOM);
}

// Interpolate exponentially over the supported zoom range so world size stays constant.
export function geographicIconSize(referenceSize: number | ExpressionSpecification, referenceZoom = REFERENCE_ZOOM): ExpressionSpecification {
  return [
    'interpolate', ['exponential', 2], ['zoom'],
    11, ['*', referenceSize, 2 ** (11 - referenceZoom)],
    22, ['*', referenceSize, 2 ** (22 - referenceZoom)],
  ];
}
