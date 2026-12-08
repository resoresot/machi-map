import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map } from 'maplibre-gl';
import { TERRAIN_EXAGGERATION, type Position } from './terrain';
import type { SeasonMode } from '../lib/season';
import { BUILDING_VERTEX_FLOATS, SCENERY_ORIGIN, type BuildingMesh } from './building-mesh';
import { STATION_HEIGHT, VIADUCT_DECK_OFFSET, VIADUCT_MIN_ZOOM } from './rail';
import { BUILDINGS_FRAGMENT_SHADER, BUILDINGS_VERTEX_SHADER } from './buildings-shaders';

export const BUILDINGS_LAYER_ID = 'scenery-buildings';
export const LANDMARK_OPACITY = 0.66;
const origin = MercatorCoordinate.fromLngLat(SCENERY_ORIGIN);

type Resources = {
  program: WebGLProgram;
  buffer: WebGLBuffer;
  vao: WebGLVertexArrayObject;
  matrix: WebGLUniformLocation | null;
  flat: WebGLUniformLocation | null;
  terrainScale: WebGLUniformLocation | null;
  pixelRatio: WebGLUniformLocation | null;
  zoom: WebGLUniformLocation | null;
  christmas: WebGLUniformLocation | null;
  depthOnly: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
};

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to allocate building shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const message = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(message ?? 'Unable to compile building shader');
}

function link(gl: WebGL2RenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, BUILDINGS_VERTEX_SHADER);
  let fragment: WebGLShader | undefined;
  let program: WebGLProgram | null = null;
  try {
    fragment = compile(gl, gl.FRAGMENT_SHADER, BUILDINGS_FRAGMENT_SHADER);
    program = gl.createProgram();
    if (!program) throw new Error('Unable to allocate building program');
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'Unable to link building program');
    }
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  }
}

function upload(gl: WebGL2RenderingContext, vertices: Float32Array): Resources {
  const previousVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
  const previousBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const program = link(gl);
  const buffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  try {
    if (!buffer || !vao) throw new Error('Unable to allocate building mesh');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    if (gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) !== vertices.byteLength) {
      throw new Error('Unable to upload building mesh');
    }
    for (const [index, size, offset] of [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 4, 10], [4, 1, 14]]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, BUILDING_VERTEX_FLOATS * 4, offset * 4);
    }
    return {
      program, buffer, vao,
      matrix: gl.getUniformLocation(program, 'u_matrix'),
      flat: gl.getUniformLocation(program, 'u_flat'),
      terrainScale: gl.getUniformLocation(program, 'u_terrainScale'),
      pixelRatio: gl.getUniformLocation(program, 'u_pixelRatio'),
      zoom: gl.getUniformLocation(program, 'u_zoom'),
      christmas: gl.getUniformLocation(program, 'u_christmas'),
      depthOnly: gl.getUniformLocation(program, 'u_depthOnly'),
      alpha: gl.getUniformLocation(program, 'u_alpha'),
    };
  } catch (error) {
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    throw error;
  } finally {
    gl.bindVertexArray(previousVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, previousBuffer);
  }
}

export class BuildingsLayer implements CustomLayerInterface {
  readonly id = BUILDINGS_LAYER_ID;
  readonly type = 'custom';
  readonly renderingMode = '3d';
  private map?: Map;
  private resources?: Resources;
  private christmas = false;
  private flat = false;
  private paused = false;
  private readonly matrix = new Float32Array(16);
  private projection?: CustomRenderMethodInput['defaultProjectionData']['mainMatrix'];

  constructor(private readonly mesh: BuildingMesh, private readonly hasRail = false) {}

  get drawsViaduct() { return Boolean(!this.flat && this.hasRail && this.resources); }

  stationIconAltitude() {
    return this.mesh.viaductGround * (this.map?.getTerrain() ? TERRAIN_EXAGGERATION : 0) +
      VIADUCT_DECK_OFFSET + 1 + STATION_HEIGHT + 1.8;
  }

  projectAltitude(position: Position, altitude: number) {
    const m = this.projection, map = this.map;
    if (!m || !map) return undefined;
    const { x, y, z } = MercatorCoordinate.fromLngLat(position, altitude);
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return undefined;
    const canvas = map.getCanvas();
    return {
      x: (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * canvas.clientWidth / 2,
      y: (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * canvas.clientHeight / 2,
    };
  }

  setFlat(flat: boolean) {
    if (this.flat === flat) return;
    this.flat = flat;
    this.map?.triggerRepaint();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) this.map?.triggerRepaint();
  }

  setSeason(mode: SeasonMode) {
    const christmas = mode === 'christmas';
    if (this.christmas === christmas) return;
    this.christmas = christmas;
    this.map?.triggerRepaint();
  }

  onAdd(map: Map, gl: WebGL2RenderingContext) {
    this.map = map;
    if (gl.isContextLost()) return;
    try {
      this.resources = upload(gl, this.mesh.vertices);
    } catch (error) {
      console.warn('3D buildings are unavailable', error);
    }
  }

  onRemove(_map: Map, gl: WebGL2RenderingContext) {
    const resources = this.resources;
    this.resources = undefined;
    this.map = undefined;
    this.projection = undefined;
    if (!resources || gl.isContextLost()) return;
    gl.deleteVertexArray(resources.vao);
    gl.deleteBuffer(resources.buffer);
    gl.deleteProgram(resources.program);
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    const map = this.map;
    const resources = this.resources;
    if (!map || this.paused || gl.isContextLost()) return;
    this.projection = defaultProjectionData.mainMatrix;
    if (!resources) return;
    const zoom = map.getZoom();
    if (zoom < VIADUCT_MIN_ZOOM) return;

    // Translate in JS precision before uploading, keeping the static vertices local
    // so iPhones can show close zooms without large-coordinate jitter.
    const m = defaultProjectionData.mainMatrix;
    this.matrix.set(m);
    for (let i = 0; i < 4; i++) this.matrix[12 + i] = m[12 + i] + m[i] * origin.x + m[4 + i] * origin.y;

    const previousProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    const previousVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const [red, green, blue, alpha] = gl.getParameter(gl.COLOR_WRITEMASK) as boolean[];
    const depthWrite = gl.getParameter(gl.DEPTH_WRITEMASK);
    const depthFunc = gl.getParameter(gl.DEPTH_FUNC);

    try {
      gl.useProgram(resources.program);
      gl.bindVertexArray(resources.vao);
      gl.uniformMatrix4fv(resources.matrix, false, this.matrix);
      gl.uniform1i(resources.flat, Number(this.flat));
      gl.uniform1f(resources.pixelRatio, map.getPixelRatio());
      gl.uniform1f(resources.zoom, zoom);
      gl.uniform1i(resources.christmas, Number(this.christmas));
      gl.uniform1f(resources.terrainScale, map.getTerrain() ? TERRAIN_EXAGGERATION : 0);

      // A depth pass keeps overlapping building faces from accumulating opacity.
      const { opaqueCount, translucentCount, railCount, stationCount } = this.mesh;
      gl.uniform1i(resources.depthOnly, 0);
      gl.uniform1f(resources.alpha, 1);
      gl.drawArrays(gl.TRIANGLES, 0, opaqueCount);
      // In 2D the existing surveyed line layers supply the railway, while
      // building roofs are visible from the same top-down camera.
      if (this.drawsViaduct) gl.drawArrays(gl.TRIANGLES, opaqueCount + translucentCount, railCount);
      if (this.flat && stationCount > 0) {
        gl.drawArrays(gl.TRIANGLES, opaqueCount + translucentCount + railCount - stationCount, stationCount);
      }
      if (translucentCount > 0) {
        gl.uniform1i(resources.depthOnly, 1);
        gl.colorMask(false, false, false, false);
        gl.drawArrays(gl.TRIANGLES, opaqueCount, translucentCount);
        gl.colorMask(red, green, blue, alpha);
        gl.depthMask(false);
        gl.depthFunc(gl.EQUAL);
        gl.uniform1i(resources.depthOnly, 0);
        gl.uniform1f(resources.alpha, LANDMARK_OPACITY);
        gl.drawArrays(gl.TRIANGLES, opaqueCount, translucentCount);
      }
    } finally {
      gl.depthFunc(depthFunc);
      gl.depthMask(depthWrite);
      gl.colorMask(red, green, blue, alpha);
      gl.bindVertexArray(previousVao);
      gl.useProgram(previousProgram);
    }
  }
}
