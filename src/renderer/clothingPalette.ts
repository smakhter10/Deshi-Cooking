import * as THREE from "three";
import type { ActorName, CharacterArt } from "./characterArt";

/** Palette values are kept in CSS, then passed to the WebGL shader in linear color space. */
export function cssPalette(name: string): string | undefined {
  const color = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return color || undefined;
}

export function applyClothingPalette(
  material: THREE.MeshBasicMaterial,
  art: CharacterArt,
  actor: ActorName,
  color?: string,
): ((frame: string) => void) | undefined {
  const first = color ? art.clothingMask(actor, "front-idle") : undefined;
  if (!first || !color) return;
  const mask = { value: first };
  const tint = { value: new THREE.Color(color) };
  // The original shirt and aprons have different midtone values.
  const midtone = { value: actor === "mili" ? 0.24 : 0.32 };
  material.onBeforeCompile = shader => {
    shader.uniforms.clothingMask = mask;
    shader.uniforms.clothingTint = tint;
    shader.uniforms.clothingMidtone = midtone;
    shader.fragmentShader = `
      uniform sampler2D clothingMask;
      uniform vec3 clothingTint;
      uniform float clothingMidtone;
    ` + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      float garment = texture2D(clothingMask, vMapUv).r;
      float shade = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / clothingMidtone;
      diffuseColor.rgb = mix(diffuseColor.rgb, min(clothingTint * shade, vec3(1.0)), garment);
    `);
  };
  material.customProgramCacheKey = () => "deshi-clothing-palette";
  return frame => {
    mask.value = art.clothingMask(actor, frame) ?? first;
  };
}

