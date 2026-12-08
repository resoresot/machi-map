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
uniform bool u_flat;

out vec2 v_uv;
out vec4 v_edges;
out vec3 v_pos;
flat out float v_detail;
flat out float v_isRoof;
flat out int v_material;
flat out vec3 v_colour;

void main() {
    // A zero-pitch perspective camera still sees sidewalls near the edges of the
    // screen. Project only the main roof onto the surveyed footprint in 2D.
    float altitude = u_flat ? 0.0 : a_position.z + a_ground * u_terrainScale;
    gl_Position = u_flat && a_surface.z >= 0.0
        ? vec4(2.0, 2.0, 2.0, 1.0)
        : u_matrix * vec4(a_position.xy, altitude, 1.0);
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

out vec4 fragColour;

const vec3 NEAR_INK = vec3(0.19, 0.15, 0.12);
const vec3 FAR_INK = vec3(0.40, 0.36, 0.32);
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

vec3 festiveBulbColour(float id) {
    float pick = fract(id * 0.6180339);
    if (pick < 0.56) return vec3(1.0, 0.87, 0.44);
    if (pick < 0.82) return vec3(1.0, 0.96, 0.82);
    return vec3(1.0, 0.46, 0.40);
}

// Distances come from a whole face, so an internal diagonal never leaves an ink line.
float outline(float width) {
    vec4 dx = dFdx(v_edges);
    vec4 dy = dFdy(v_edges);
    vec4 unitPerPixel = max(sqrt(dx * dx + dy * dy), vec4(0.00001)) * u_pixelRatio;
    vec4 px = v_edges / unitPerPixel;
    vec4 line = step(vec4(0.0), v_edges) * (1.0 - smoothstep(max(0.0, width - 0.4), width + 0.4, px));
    return max(max(line.x, line.y), max(line.z, line.w));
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

float sunWindow(vec2 uv, vec2 pane, vec2 aa) {
    return repeatedCoverage(uv.x, 0.50, pane.x, aa.x)
         * repeatedCoverage(uv.y, 0.59, pane.y, aa.y);
}

vec3 facade(vec3 colour, vec3 ink, vec2 uv, vec2 aa) {
    bool sun = v_material == SUNSTAGE;
    vec2 cell = fract(uv);
    vec2 css = 0.5 / (aa * u_pixelRatio);
    vec2 window = cell - vec2(0.5, 0.59);
    vec2 pane = vec2(sun ? 0.35 : 0.31, sun ? 0.23 : 0.26);
    float fade = sun ? 1.0 : detailFade(min(2.0 * pane.x * css.x, 2.0 * pane.y * css.y));
    float trim = sun ? sunWindow(uv, pane + vec2(0.045), aa) : box(window, pane + vec2(0.045), aa);
    float glass = sun ? sunWindow(uv, pane, aa) : box(window, pane, aa);
    vec3 glazing = sun ? vec3(0.37, 0.42, 0.44) : vec3(0.60, 0.82, 0.92);
    if (u_christmas) {
        vec2 wid = floor(uv);
        float rnd = hash12(wid + floor(v_pos.xy * 12000.0));
        if (rnd < 0.38) {
            glazing = rnd < 0.18
                ? vec3(1.0, 0.85, 0.45)
                : rnd < 0.30
                    ? vec3(0.99, 0.74, 0.39)
                    : vec3(1.0, 0.93, 0.74);
        } else {
            glazing = mix(glazing, vec3(0.24, 0.28, 0.35), 0.36);
        }
    }
    colour = mix(colour, ink, trim * fade);
    colour = mix(colour, glazing, glass * fade);
    if (sun) {
        float rail = stripe(cell.y - 0.28, 0.038, aa.y);
        colour = mix(colour, ink, rail * detailFade(css.y * 0.45) * 0.65 * v_detail);
        float slab = repeatedCoverage(uv.y, 0.19, 0.052, aa.y);
        colour = mix(colour, vec3(0.85, 0.81, 0.76), slab * 0.65 * v_detail);
    }
    return colour;
}

void main() {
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
        inkColour = mix(vec3(0.32, 0.25, 0.19), NEAR_INK, near);
    }
    vec3 colour = v_colour;
    if (v_material == SUNSTAGE || v_material == STATION) {
        colour = facade(colour, inkColour, v_uv, aa);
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
    float width = translucent ? mix(0.85, 1.15, near) : mix(0.6, 1.0, near);
    float ink = outline(width) * mix(translucent ? 0.86 : 0.72, 1.0, smoothstep(15.0, 17.0, u_zoom));
    if (u_christmas && v_material != PAVING && v_material != FOLIAGE) {
        if (v_isRoof > 0.5) {
            // Soft storybook snow blanket on building roofs with a gentle cool-white shadow near edges.
            vec4 dx = dFdx(v_edges);
            vec4 dy = dFdy(v_edges);
            vec4 unitPerPixel = max(sqrt(dx * dx + dy * dy), vec4(0.00001)) * u_pixelRatio;
            vec4 px = v_edges / unitPerPixel;
            vec4 rim = step(vec4(0.0), v_edges) * (1.0 - smoothstep(1.5, 6.0, px));
            float snowEdge = max(max(rim.x, rim.y), max(rim.z, rim.w));
            vec3 snow = mix(vec3(0.98, 0.98, 0.97), vec3(0.87, 0.91, 0.95), snowEdge * 0.55);
            colour = mix(colour, snow, 0.68);
        } else if (v_material == SUNSTAGE || v_material == STATION) {
            // Subtle warm winter-evening glow on walls to complement the lit windows.
            colour = mix(colour, vec3(0.94, 0.87, 0.78), 0.08);
        }
    }
    colour = mix(colour, inkColour, ink);
    float alpha = mix(u_alpha, 0.95, ink);
    fragColour = vec4(colour * alpha, alpha);
}
`;
