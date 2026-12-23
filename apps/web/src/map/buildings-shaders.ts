import { Material } from './building-mesh';

export const BUILDINGS_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_surface;
layout(location = 2) in vec4 a_edges;
layout(location = 3) in vec4 a_style;
layout(location = 4) in float a_ground;

uniform mat4 u_matrix;
uniform float u_terrainScale;
uniform float u_heightScale;
uniform float u_terrainDepthLift;
uniform bool u_flat;
uniform bool u_composite;
out vec2 v_screenUv;

out vec2 v_uv;
out vec4 v_edges;
out vec3 v_pos;
flat out float v_detail;
flat out float v_isRoof;
flat out int v_material;
flat out vec3 v_colour;

void main() {
    if (u_composite) {
        vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
        v_screenUv = corner;
        gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
        return;
    }
    // A zero-pitch perspective camera still sees sidewalls near the edges of the
    // screen. Project only the main roof onto the surveyed footprint in 2D.
    float altitude = u_flat ? 0.0 : a_position.z * u_heightScale + a_ground * u_terrainScale;
    gl_Position = u_flat && a_surface.z >= 0.0
        ? vec4(2.0, 2.0, 2.0, 1.0)
        : u_matrix * vec4(a_position.xy, altitude, 1.0);
    if (u_terrainDepthLift > 0.0 && gl_Position.w > 0.0) {
        // Take z/w from a higher altitude, but retain the original x, y and w.
        vec2 liftedDepth = gl_Position.zw + u_matrix[2].zw * u_terrainDepthLift;
        if (liftedDepth.y > 0.0) {
            float liftedZ = liftedDepth.x / liftedDepth.y * gl_Position.w;
            gl_Position.z = min(gl_Position.z, max(-gl_Position.w, liftedZ));
        }
    }
    // In plan view the equipment cap and main roof share z=0. Offset only the
    // cap's depth so both passes keep the drawn outline and projected position.
    if (u_flat && int(a_style.x) == ${Material.SunStageRoofEquipment}) {
        gl_Position -= vec4(0.0, 0.0, gl_Position.w * 0.00005, 0.0);
    }
    v_uv = a_surface.xy;
    v_pos = a_position;
    v_detail = max(a_surface.z, 0.0);
    v_isRoof = a_surface.z < 0.0 ? 1.0 : 0.0;
    v_edges = a_edges;
    v_material = int(a_style.x);
    v_colour = a_style.yzw;
}
`;

export const BUILDINGS_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
in vec2 v_screenUv;
in vec4 v_edges;
in vec3 v_pos;
flat in float v_detail;
flat in float v_isRoof;
flat in int v_material;
flat in vec3 v_colour;

uniform bool u_depthOnly;
uniform bool u_christmas;
uniform float u_alpha;
uniform float u_pixelRatio;
uniform float u_zoom;
uniform bool u_watercolor;
uniform bool u_composite;
uniform sampler2D u_watercolorImage;

out vec4 fragColour;

const vec3 NEAR_INK = vec3(0.16, 0.15, 0.14);
const vec3 FAR_INK = vec3(0.28, 0.27, 0.25);
const int ROOF_EQUIPMENT = ${Material.SunStageRoofEquipment};
const int SUNSTAGE = ${Material.SunStage};
const int STATION = ${Material.Station};
const int STEEL = ${Material.Steel};
const int GLASS = ${Material.Glass};
const int PAVING = ${Material.Paving};
const int FOLIAGE = ${Material.Foliage};

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 festiveBulbColour(float id) {
    float pick = fract(id * 0.6180339);
    if (pick < 0.56) return vec3(1.0, 0.87, 0.44);
    if (pick < 0.82) return vec3(1.0, 0.96, 0.82);
    return vec3(1.0, 0.46, 0.40);
}

// Distances come from a whole face, so an internal diagonal never leaves an ink line.
// Add subtle hand-drawn wobble and occasional natural pen-lift breaks.
float outline(float width) {
    vec4 dx = dFdx(v_edges);
    vec4 dy = dFdy(v_edges);
    vec4 unitPerPixel = max(sqrt(dx * dx + dy * dy), vec4(0.00001)) * u_pixelRatio;
    vec4 px = v_edges / unitPerPixel;
    vec2 worldSeed = v_pos.xy * 180000.0 + vec2(v_pos.z * 95000.0, v_pos.z * 61000.0);
    float wobble = (valueNoise(worldSeed * 0.35) - 0.5) * (u_watercolor ? 0.42 : 0.75);
    float gapNoise = valueNoise(worldSeed * 0.14 + vec2(13.7, 29.1));
    float penLift = smoothstep(0.11, 0.24, gapNoise);
    vec4 line = step(vec4(0.0), v_edges) * (1.0 - smoothstep(max(0.0, width + wobble - 0.45), width + wobble + 0.5, px));
    return max(max(line.x, line.y), max(line.z, line.w)) * mix(0.22, 1.0, penLift);
}

float box(vec2 p, vec2 halfSize, vec2 aa) {
    vec2 mask = 1.0 - smoothstep(halfSize - aa, halfSize + aa, abs(p));
    return mask.x * mask.y;
}

float stripe(float offset, float halfWidth, float aa) {
    return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(offset));
}

float detailFade(float cssPixelsPerCell) {
    return smoothstep(3.0, 5.5, cssPixelsPerCell);
}

// Integrate a repeated stripe over a pixel so subpixel panes leave their
// coverage in the facade rather than disappearing at an arbitrary zoom.
float repeatedCoverage(float uv, float centre, float halfWidth, float aa) {
    vec2 endpoints = uv - centre + halfWidth + vec2(-aa, aa);
    float width = 2.0 * halfWidth;
    vec2 coverage = floor(endpoints) * width + min(fract(endpoints), vec2(width));
    return clamp((coverage.y - coverage.x) / (2.0 * aa), 0.0, 1.0);
}

vec3 glazingColour(vec3 daylight, float variation) {
    if (!u_christmas) return daylight;
    if (variation < 0.18) return vec3(1.0, 0.85, 0.45);
    if (variation < 0.30) return vec3(0.99, 0.74, 0.39);
    if (variation < 0.38) return vec3(1.0, 0.93, 0.74);
    return mix(daylight, vec3(0.24, 0.28, 0.35), 0.36);
}

vec3 sunStageRows(vec3 wall, vec2 uv, vec2 aa) {
    float bays = repeatedCoverage(uv.x, 0.50, 0.36, aa.x);
    float windows = repeatedCoverage(uv.y, 0.60, 0.22, aa.y);
    float glass = bays * windows;
    float balcony = repeatedCoverage(uv.x, 0.50, 0.45, aa.x)
        * repeatedCoverage(uv.y, 0.27, 0.072, aa.y);
    float variation = hash12(floor(uv) + floor(v_pos.xy * 12000.0));
    vec3 sky = mix(vec3(0.43, 0.66, 0.78), vec3(0.60, 0.77, 0.85), variation);
    vec3 colour = mix(wall, glazingColour(sky, variation), 0.86 * glass);
    vec3 balconyShade = mix(vec3(0.66, 0.54, 0.43), vec3(0.72, 0.65, 0.56), variation);
    return mix(colour, balconyShade, balcony * mix(0.25, 0.59, v_detail));
}

vec3 sunStageFacade(vec3 wall, vec2 uv, vec2 aa, vec2 css) {
    // Combine adjacent floors or bays when one row/cell is close to a pixel.
    // Crossfade paints rather than changing phases abruptly during zoom.
    vec2 detailed = smoothstep(vec2(2.1, 2.6), vec2(4.2, 4.9), css);
    if (min(detailed.x, detailed.y) >= 1.0) return sunStageRows(wall, uv, aa);
    const vec2 overviewScale = vec2(0.5);
    vec3 overview = sunStageRows(wall, uv * overviewScale, aa * overviewScale);
    return mix(overview, sunStageRows(wall, uv, aa), min(detailed.x, detailed.y));
}

vec3 stationFacade(vec3 colour, vec3 ink, vec2 uv, vec2 aa) {
    vec2 window = fract(uv) - vec2(0.5, 0.59);
    vec2 pane = vec2(0.31, 0.26);
    vec2 css = 0.5 / (aa * u_pixelRatio);
    float fade = detailFade(min(2.0 * pane.x * css.x, 2.0 * pane.y * css.y));
    float variation = hash12(floor(uv) + floor(v_pos.xy * 12000.0));
    vec3 glazing = glazingColour(vec3(0.62, 0.84, 0.96), variation);
    colour = mix(colour, ink, box(window, pane + vec2(0.04), aa) * fade * 0.85);
    return mix(colour, glazing, box(window, pane, aa) * fade);
}

void main() {
    if (u_composite) {
        fragColour = texture(u_watercolorImage, v_screenUv);
        return;
    }
    if (u_depthOnly) {
        fragColour = vec4(0.0);
        return;
    }

    vec2 aa = max(0.5 * fwidth(v_uv), vec2(0.00001));
    vec2 css = 0.5 / (aa * u_pixelRatio);
    float near = smoothstep(16.0, 17.0, u_zoom);
    vec3 inkColour = mix(FAR_INK, NEAR_INK, near);
    bool translucent = u_alpha < 1.0;
    if (translucent) {
        inkColour = mix(vec3(0.18, 0.18, 0.20), NEAR_INK, near);
    }
    vec3 colour = v_colour;
    bool roof = v_isRoof > 0.5;
    if (u_watercolor && v_material != FOLIAGE && v_material != PAVING) {
        vec3 normal = cross(dFdx(v_pos) * 100000.0, dFdy(v_pos) * 100000.0);
        vec3 surfaceNormal = normal * inversesqrt(max(dot(normal, normal), 1e-20));
        if (!gl_FrontFacing) surfaceNormal = -surfaceNormal;
        roof = roof || abs(surfaceNormal.z) > 0.60;
        inkColour = mix(vec3(0.63, 0.53, 0.41), vec3(0.56, 0.46, 0.35), near);
        float light = clamp(0.5 + dot(surfaceNormal, vec3(-0.36, -0.29, 0.43)), 0.0, 1.0);
        float brightness = dot(v_colour, vec3(0.2126, 0.7152, 0.0722));
        if (roof) {
            vec3 roofWash = mix(vec3(0.76, 0.68, 0.55), vec3(0.93, 0.87, 0.73), light);
            // Dark railway tracks keep their contrast; tinted roofs keep some of their original hue.
            colour = mix(v_colour, roofWash, 0.78 * smoothstep(0.26, 0.62, brightness));
            if (v_material == ROOF_EQUIPMENT) {
                colour = mix(vec3(0.61, 0.52, 0.43), vec3(0.79, 0.71, 0.57), light);
            }
        } else {
            vec3 wallWash = mix(vec3(0.75, 0.67, 0.58), vec3(0.95, 0.88, 0.76), light);
            colour = mix(v_colour, wallWash, v_material == SUNSTAGE ? 0.85 : 0.66);
        }
    }
    // Soft watercolor wash & fine paper grain on building surfaces to blend with hand-drawn sprites.
    if (v_material != FOLIAGE && v_material != PAVING) {
        vec2 paperUv = v_pos.xy * 95000.0 + vec2(v_pos.z * 60000.0);
        float wash = valueNoise(paperUv * 0.18) - 0.5;
        float grain = valueNoise(paperUv * 2.4) - 0.5;
        colour += vec3(wash * 0.045 + grain * 0.018, wash * 0.04 + grain * 0.016, wash * 0.025 + grain * 0.014)
            * (u_watercolor ? 1.65 : 1.0);
        colour = clamp(colour, 0.0, 1.0);
    }
    if (v_material == SUNSTAGE) {
        colour = sunStageFacade(colour, v_uv, aa, css);
    } else if (v_material == STATION) {
        colour = stationFacade(colour, inkColour, v_uv, aa);
    } else if (v_material == PAVING) {
        const float repeat = 1.55;
        vec2 tile = fract(v_uv * repeat + 0.5) - 0.5;
        float grout = max(stripe(tile.x, 0.055, aa.x * repeat) * detailFade(css.x / repeat),
                          stripe(tile.y, 0.055, aa.y * repeat) * detailFade(css.y / repeat));
        colour = mix(colour, inkColour, grout * 0.29);
    } else if (v_material == GLASS || v_material == STEEL) {
        vec2 cell = fract(v_uv + 0.5) - 0.5;
        float ribs = max(stripe(cell.x, 0.035, aa.x) * detailFade(css.x),
                         stripe(cell.y, 0.045, aa.y) * detailFade(css.y));
        colour = mix(colour, inkColour, ribs * v_detail * 0.46);
        if (u_christmas) {
            colour = mix(colour, vec3(0.98, 0.89, 0.68), v_material == GLASS ? 0.28 : 0.08);
        }
    } else if (v_material == FOLIAGE) {
        float dapple = 0.5 + 0.5 * sin(v_uv.x * 5.2 + cos(v_uv.y * 4.7));
        colour = mix(colour * 0.92, colour * 1.08, dapple);
        if (u_christmas) {
            // Deepen into festive evergreen and dot the canopy with warm ornaments/lights (v_uv is in metres).
            colour = mix(colour, vec3(0.16, 0.36, 0.22), 0.38);
            vec2 grid = v_uv * 2.4;
            vec2 cell = fract(grid) - 0.5;
            float rnd = hash12(floor(grid) + floor(v_colour.rg * 100.0));
            if (rnd > 0.52) {
                float glow = (1.0 - smoothstep(0.08, 0.30, length(cell))) * smoothstep(15.2, 16.8, u_zoom);
                colour = mix(colour, festiveBulbColour(rnd * 23.0), glow * 0.96);
            }
        }
    }
    float width = translucent ? mix(1.25, 1.85, near) : mix(1.0, 1.6, near);
    if (u_watercolor) width = mix(0.55, 0.92, near);
    float ink = outline(width) * mix(translucent ? 0.90 : 0.84, 1.0, smoothstep(14.5, 16.5, u_zoom));
    if (u_watercolor) ink *= v_material == ROOF_EQUIPMENT ? 0.86 : 0.69;
    if (u_christmas && v_material != PAVING && v_material != FOLIAGE) {
        if (v_isRoof > 0.5 || (u_watercolor && roof && dot(v_colour, vec3(0.3333)) > 0.56)) {
            // Soft storybook snow blanket on building roofs with a gentle cool-white shadow near edges.
            vec4 dx = dFdx(v_edges);
            vec4 dy = dFdy(v_edges);
            vec4 unitPerPixel = max(sqrt(dx * dx + dy * dy), vec4(0.00001)) * u_pixelRatio;
            vec4 px = v_edges / unitPerPixel;
            vec4 rim = step(vec4(0.0), v_edges) * (1.0 - smoothstep(1.5, 6.0, px));
            float snowEdge = max(max(rim.x, rim.y), max(rim.z, rim.w));
            vec3 snow = mix(vec3(0.98, 0.98, 0.97), vec3(0.87, 0.91, 0.95), snowEdge * 0.55);
            if (u_watercolor) snow = mix(vec3(0.95, 0.91, 0.84), vec3(0.77, 0.80, 0.81), snowEdge * 0.55);
            colour = mix(colour, snow, v_material == ROOF_EQUIPMENT ? 0.17 : (u_watercolor ? 0.48 : 0.68));
        } else if (v_material == SUNSTAGE || v_material == STATION) {
            // Subtle warm winter-evening glow on walls to complement the lit windows.
            colour = mix(colour, vec3(0.94, 0.87, 0.78), 0.08);
        }
    }
    colour = mix(colour, inkColour, ink);
    float alpha = mix(u_alpha, u_watercolor && !translucent ? 0.85 : 0.95, ink);
    fragColour = vec4(colour * alpha, alpha);
}
`;
