import * as THREE from "three";

export const DIAGONAL_COOK_VIEWS = ["straight-front", "profile", "straight-rear"] as const;

export interface FrameBounds {
  /** Fraction of the texture height covered by the solid silhouette. */
  height: number;
  /** Bottom of the silhouette, measured down from the top of the texture. */
  bottom: number;
  torsoWidth: number;
  /** Horizontal center relative to the middle of the texture. */
  torsoCenter: number;
}

/**
 * Keep the reference head, arms and apron for the entire stride. Blend into
 * the registered leg pose around the knees, where the trouser fabric joins.
 */
export function blendDiagonalLegs(
  base: ImageData, step: ImageData, baseCutoff: number, stepCutoff: number, profile = false,
  mask?: { base: ImageData; step: ImageData },
): void {
  // The side view needs the whole swinging thigh. Head-on legs can join lower, under the apron.
  const start = Math.round(base.height * (profile ? 0.59 : 0.68));
  const end = Math.round(base.height * (profile ? 0.68 : 0.76));
  for (let y = 0; y < base.height; y++) {
    const progress = THREE.MathUtils.smoothstep(y, start, end);
    for (let x = 0; x < base.width; x++) {
      const i = (y * base.width + x) * 4;
      const baseAlpha = base.data[i + 3]! >= baseCutoff ? base.data[i + 3]! : 0;
      const stepAlpha = step.data[i + 3]! >= stepCutoff ? step.data[i + 3]! : 0;
      const baseWeight = baseAlpha * (1 - progress);
      const stepWeight = stepAlpha * progress;
      const alpha = baseWeight + stepWeight;
      base.data[i + 3] = alpha;
      if (alpha === 0 || stepWeight === 0) continue;
      for (let c = 0; c < 3; c++) {
        base.data[i + c] = (base.data[i + c]! * baseWeight + step.data[i + c]! * stepWeight) / alpha;
      }
      if (mask) {
        const shade = (mask.base.data[i]! * baseWeight + mask.step.data[i]! * stepWeight) / alpha;
        mask.base.data[i] = mask.base.data[i + 1] = mask.base.data[i + 2] = shade;
      }
    }
  }
}

export function composeDiagonalFrame(
  scratch: CanvasRenderingContext2D,
  base: THREE.Texture<HTMLImageElement>, step: THREE.Texture<HTMLImageElement>,
  baseBounds: FrameBounds, stepBounds: FrameBounds,
  baseCutoff: number, stepCutoff: number, mirrorLegs: boolean, profile: boolean,
  clothing?: { base: THREE.Texture<HTMLImageElement>; step: THREE.Texture<HTMLImageElement> },
): { sprite: THREE.CanvasTexture; mask?: THREE.CanvasTexture } {
  const baseImage: HTMLImageElement = base.image;
  const stepImage: HTMLImageElement = step.image;
  const canvas = document.createElement("canvas");
  const width = canvas.width = baseImage.width;
  const height = canvas.height = baseImage.height;
  const target = canvas.getContext("2d")!;
  target.drawImage(baseImage, 0, 0);
  const basePixels = target.getImageData(0, 0, width, height);

  scratch.canvas.width = width;
  scratch.canvas.height = height;
  const sy = baseBounds.height * height / (stepBounds.height * stepImage.height);
  const widthRatio = baseBounds.torsoWidth * width / (stepBounds.torsoWidth * stepImage.width);
  const sx = THREE.MathUtils.clamp(widthRatio, 0.86, 1.14) * (mirrorLegs ? -1 : 1);
  const dx = (0.5 + baseBounds.torsoCenter) * width - (0.5 + stepBounds.torsoCenter) * stepImage.width * sx;
  const dy = baseBounds.bottom * height - stepBounds.bottom * stepImage.height * sy;
  scratch.setTransform(sx, 0, 0, sy, dx, dy);
  scratch.drawImage(stepImage, 0, 0);
  const stepPixels = scratch.getImageData(0, 0, width, height);
  let layers: { base: ImageData; step: ImageData } | undefined;
  let maskCanvas: HTMLCanvasElement | undefined;
  let maskTarget: CanvasRenderingContext2D | undefined;
  if (clothing) {
    maskCanvas = document.createElement("canvas");
    maskCanvas.width = width;
    maskCanvas.height = height;
    maskTarget = maskCanvas.getContext("2d")!;
    maskTarget.drawImage(clothing.base.image, 0, 0);
    scratch.canvas.width = width;
    scratch.setTransform(sx, 0, 0, sy, dx, dy);
    scratch.drawImage(clothing.step.image, 0, 0);
    layers = { base: maskTarget.getImageData(0, 0, width, height), step: scratch.getImageData(0, 0, width, height) };
  }

  blendDiagonalLegs(basePixels, stepPixels, baseCutoff, stepCutoff, profile, layers);
  target.putImageData(basePixels, 0, 0);
  const sprite = new THREE.CanvasTexture(canvas);
  sprite.colorSpace = THREE.SRGBColorSpace;
  sprite.anisotropy = base.anisotropy;
  if (maskCanvas && maskTarget && layers) {
    maskTarget.putImageData(layers.base, 0, 0);
    return { sprite, mask: new THREE.CanvasTexture(maskCanvas) };
  }
  return { sprite };
}
