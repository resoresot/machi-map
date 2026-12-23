import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map } from 'maplibre-gl';
import { TERRAIN_EXAGGERATION, type Position } from './terrain';
import type { SeasonMode } from '../lib/season';
import { BUILDING_VERTEX_FLOATS, SCENERY_ORIGIN, type BuildingMesh } from './building-mesh';
import { STATION_HEIGHT, VIADUCT_DECK_OFFSET, VIADUCT_MIN_ZOOM } from './rail';
import { sunStageScale } from './spot-collisions';
import { BUILDINGS_FRAGMENT_SHADER, BUILDINGS_VERTEX_SHADER } from './buildings-shaders';

export const BUILDINGS_LAYER_ID = 'scenery-buildings';
export const LANDMARK_OPACITY = 0.9;
const origin = MercatorCoordinate.fromLngLat(SCENERY_ORIGIN);
// Terrain fallback depth bias fades independently of tower height.
const MAX_TERRAIN_DEPTH_LIFT = 9 * origin.meterInMercatorCoordinateUnits();

type Resources = {
  program: WebGLProgram;
  buffer: WebGLBuffer;
  vao: WebGLVertexArrayObject;
  matrix: WebGLUniformLocation | null;
  flat: WebGLUniformLocation | null;
  heightScale: WebGLUniformLocation | null;
  terrainDepthLift: WebGLUniformLocation | null;
  terrainScale: WebGLUniformLocation | null;
  pixelRatio: WebGLUniformLocation | null;
  zoom: WebGLUniformLocation | null;
  christmas: WebGLUniformLocation | null;
  depthOnly: WebGLUniformLocation | null;
  alpha: WebGLUniformLocation | null;
  watercolor: WebGLUniformLocation | null;
  composite: WebGLUniformLocation | null;
  watercolorImage: WebGLUniformLocation | null;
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
      heightScale: gl.getUniformLocation(program, 'u_heightScale'),
      terrainDepthLift: gl.getUniformLocation(program, 'u_terrainDepthLift'),
      zoom: gl.getUniformLocation(program, 'u_zoom'),
      christmas: gl.getUniformLocation(program, 'u_christmas'),
      depthOnly: gl.getUniformLocation(program, 'u_depthOnly'),
      alpha: gl.getUniformLocation(program, 'u_alpha'),
      watercolor: gl.getUniformLocation(program, 'u_watercolor'),
      composite: gl.getUniformLocation(program, 'u_composite'),
      watercolorImage: gl.getUniformLocation(program, 'u_watercolorImage'),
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

type BuildingTarget = {
  framebuffer: WebGLFramebuffer;
  colour: WebGLTexture;
  depth: WebGLRenderbuffer;
  width: number;
  height: number;
};

function deleteTarget(gl: WebGL2RenderingContext, target: BuildingTarget) {
  gl.deleteFramebuffer(target.framebuffer);
  gl.deleteTexture(target.colour);
  gl.deleteRenderbuffer(target.depth);
}

function createTarget(gl: WebGL2RenderingContext, width: number, height: number): BuildingTarget | undefined {
  const framebuffer = gl.createFramebuffer(), colour = gl.createTexture(), depth = gl.createRenderbuffer();
  if (!framebuffer || !colour || !depth) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(colour);
    gl.deleteRenderbuffer(depth);
    return;
  }
  const target = { framebuffer, colour, depth, width, height };
  const previousFramebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
  const previousRenderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING);
  let complete = false;
  try {
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
    gl.bindTexture(gl.TEXTURE_2D, colour);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    complete = gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (complete) return target;
  } finally {
    gl.bindRenderbuffer(gl.RENDERBUFFER, previousRenderbuffer);
    gl.bindTexture(gl.TEXTURE_2D, previousTexture);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousFramebuffer);
    if (!complete) deleteTarget(gl, target);
  }
}

const CLEAR_COLOUR = new Float32Array(4);
const CLEAR_DEPTH = new Float32Array([1]);

export class BuildingsLayer implements CustomLayerInterface {
  readonly id = BUILDINGS_LAYER_ID;
  readonly type = 'custom';
  readonly renderingMode = '3d';
  private map?: Map;
  private resources?: Resources;
  private target?: BuildingTarget;
  private targetSize?: string;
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
    if (this.target && !gl.isContextLost()) deleteTarget(gl, this.target);
    this.target = undefined;
    this.targetSize = undefined;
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
      gl.uniform1f(resources.heightScale, 1);
      gl.uniform1f(resources.terrainDepthLift, 0);
      gl.uniform1i(resources.composite, 0);
      gl.uniform1i(resources.watercolor, 0);
      gl.uniform1i(resources.christmas, Number(this.christmas));
      const hasTerrain = Boolean(map.getTerrain());
      gl.uniform1f(resources.terrainScale, hasTerrain ? TERRAIN_EXAGGERATION : 0);

      // A depth pass keeps overlapping building faces from accumulating opacity.
      const { opaqueCount, translucentCount, railCount, stationCount } = this.mesh;
      gl.uniform1i(resources.depthOnly, 0);
      gl.uniform1f(resources.alpha, 1);
      gl.drawArrays(gl.TRIANGLES, 0, opaqueCount);
      // In 2D the existing surveyed line layers supply the railway, while
      // building roofs are visible from the same top-down camera.
      gl.uniform1i(resources.watercolor, 1);
      if (this.drawsViaduct) gl.drawArrays(gl.TRIANGLES, opaqueCount + translucentCount, railCount);
      if (this.flat && stationCount > 0) {
        gl.drawArrays(gl.TRIANGLES, opaqueCount + translucentCount + railCount - stationCount, stationCount);
      }
      if (translucentCount > 0) {
        const heightScale = sunStageScale(zoom);
        const target = hasTerrain && !this.flat ? this.terrainTarget(gl) : undefined;
        const draw = (isolated: boolean) => {
          gl.uniform1f(resources.heightScale, heightScale);
          const lift = hasTerrain && !this.flat && !isolated
            ? MAX_TERRAIN_DEPTH_LIFT * Math.max(0, Math.min(1, (18.5 - zoom) / 2)) : 0;
          gl.uniform1f(resources.terrainDepthLift, lift);
          gl.uniform1i(resources.depthOnly, 1);
          gl.colorMask(false, false, false, false);
          gl.drawArrays(gl.TRIANGLES, opaqueCount, translucentCount);
          gl.colorMask(red, green, blue, alpha);
          gl.depthMask(false);
          gl.depthFunc(gl.EQUAL);
          gl.uniform1i(resources.depthOnly, 0);
          gl.uniform1f(resources.alpha, LANDMARK_OPACITY);
          gl.drawArrays(gl.TRIANGLES, opaqueCount, translucentCount);
        };
        if (target) this.drawOverTerrain(gl, resources, target, draw);
        else draw(false);
      }
    } finally {
      gl.depthFunc(depthFunc);
      gl.depthMask(depthWrite);
      gl.colorMask(red, green, blue, alpha);
      gl.bindVertexArray(previousVao);
      gl.useProgram(previousProgram);
    }
  }

  private terrainTarget(gl: WebGL2RenderingContext) {
    const [, , width, height] = gl.getParameter(gl.VIEWPORT) as Int32Array;
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) return;
    const size = `${width}x${height}`;
    if (size !== this.targetSize) {
      if (this.target) deleteTarget(gl, this.target);
      this.target = createTarget(gl, width, height);
      this.targetSize = size;
    }
    return this.target;
  }

  private drawOverTerrain(
    gl: WebGL2RenderingContext, resources: Resources, target: BuildingTarget, draw: (isolated: boolean) => void,
  ) {
    // Preserve the projected mesh and its own depth ordering without the DEM's foreground depth.
    const framebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const texture = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE) - gl.TEXTURE0;
    const [x, y, width, height] = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const [near, far] = gl.getParameter(gl.DEPTH_RANGE) as Float32Array;
    const depthEnabled = gl.isEnabled(gl.DEPTH_TEST);
    try {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthRange(0, 1);
      gl.depthFunc(gl.LEQUAL);
      gl.clearBufferfv(gl.COLOR, 0, CLEAR_COLOUR);
      gl.clearBufferfv(gl.DEPTH, 0, CLEAR_DEPTH);
      draw(true);

      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
      gl.viewport(x, y, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.bindTexture(gl.TEXTURE_2D, target.colour);
      gl.uniform1i(resources.watercolorImage, unit);
      gl.uniform1i(resources.composite, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } finally {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.viewport(x, y, width, height);
      gl.depthRange(near, far);
      if (depthEnabled) gl.enable(gl.DEPTH_TEST);
      else gl.disable(gl.DEPTH_TEST);
    }
  }

}
