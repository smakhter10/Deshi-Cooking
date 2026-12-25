import * as THREE from "three";
import { getItem } from "../core/items";
import type { RunState } from "../core/run";
import type { ItemView } from "./itemView";

function puffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const falloff = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  falloff.addColorStop(0, "rgba(255,255,255,0.95)");
  falloff.addColorStop(0.5, "rgba(255,255,255,0.55)");
  falloff.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

/** Small fixed pool. Each plume stays anchored to the actual glass, including shared tables. */
export function createServiceParticles() {
  const group = new THREE.Group();
  group.name = "service-particles";
  const texture = puffTexture();
  const pool = Array.from({ length: 24 }, () => {
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
    const particle = new THREE.Sprite(material);
    particle.visible = false;
    group.add(particle);
    return particle;
  });
  const waterMaterial = new THREE.MeshBasicMaterial({
    color: 0xafe4f1, transparent: true, opacity: 0.58, depthWrite: false, toneMapped: false,
  });
  const waterFlow = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.032, 1, 8), waterMaterial);
  waterFlow.name = "sink-faucet-flow";
  waterFlow.visible = false;
  group.add(waterFlow);
  const origin = new THREE.Vector3();
  let elapsed = 0;

  return {
    group,
    sync(state: RunState, items: ItemView, dt: number, active: boolean): void {
      group.visible = active;
      if (!active) return;
      elapsed += dt;
      let cursor = 0;

      for (const guest of state.customers) {
        if ((guest.status !== "served" && guest.status !== "eating") ||
          (guest.dish !== "lal_cha" && guest.dish !== "dudh_cha") ||
          !guest.dishwareId || !items.positionOf(guest.dishwareId, origin)) continue;
        for (let i = 0; i < 3; i++) {
          const puff = pool[cursor];
          if (!puff) break;
          cursor++;
          const t = (elapsed * 0.85 + i / 3 + guest.id * 0.19) % 1;
          puff.visible = true;
          puff.material.color.setHex(0xfff7e5);
          puff.material.opacity = Math.sin(t * Math.PI) * 0.46;
          puff.scale.setScalar(0.065 + t * 0.105);
          puff.position.copy(origin);
          puff.position.x += Math.sin(t * 4 + i) * 0.035;
          puff.position.y += 0.14 + t * 0.27;
        }
      }

      const wash = state.washing;
      waterFlow.visible = false;
      if (wash?.active && items.positionOf(wash.dishwareId, origin)) {
        // The porcelain tap outlet sits above the sink's dishware slot.
        const outletY = 0.842;
        const dishware = getItem(state, wash.dishwareId);
        const landingY = origin.y + (dishware?.type === "cup" ? 0.101 : 0.036);
        waterFlow.position.set(origin.x, (outletY + landingY) / 2, origin.z);
        waterFlow.scale.y = outletY - landingY;
        waterFlow.visible = true;
        for (let i = 0; i < 6; i++) {
          const drop = pool[cursor];
          if (!drop) break;
          cursor++;
          const t = (wash.elapsed * 3.1 + i / 6) % 1;
          const angle = i * 2.4 + Math.floor(wash.elapsed * 3.1 + i / 6);
          drop.visible = true;
          drop.material.color.setHex(i % 2 ? 0xb1eae9 : 0xecfdfc);
          drop.material.opacity = Math.sin(t * Math.PI) * 0.87;
          drop.scale.setScalar(0.045 - t * 0.019);
          drop.position.copy(origin);
          drop.position.x += Math.cos(angle) * t * 0.22;
          drop.position.y += 0.13 + Math.sin(t * Math.PI) * 0.16;
          drop.position.z += Math.sin(angle) * t * 0.22;
        }
      }
      for (; cursor < pool.length; cursor++) pool[cursor]!.visible = false;
    },
    dispose(): void {
      for (const particle of pool) particle.material.dispose();
      waterFlow.geometry.dispose();
      waterMaterial.dispose();
      texture.dispose();
      group.removeFromParent();
    },
  };
}

