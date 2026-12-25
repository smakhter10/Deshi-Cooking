import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import type { RunState } from "../core/run";
import { isCustomerSeated } from "../core/service";
import { CharacterSprite } from "./player";
import type { CharacterArt } from "./characterArt";
import { cssPalette } from "./clothingPalette";

export function createServiceView(art: CharacterArt, camera: THREE.Camera) {
  const group = new THREE.Group();
  const actors = new Map<number, CharacterSprite>();
  return {
    group,
    sync(state: RunState, dt: number, reducedMotion: boolean): void {
      for (const customer of state.customers) {
        let actor = actors.get(customer.id);
        if (!actor) {
          const guest = customer.id % 2 === 0 ? "guest-indigo" : "guest-ochre";
          const colorIndex = Math.floor(customer.id / 2) % 3 + 1;
          const color = guest === "guest-ochre" ? cssPalette("--guest-shirt-" + colorIndex) : undefined;
          actor = new CharacterSprite(art, guest, camera, undefined, color);
          actor.object.scale.setScalar(0.93);
          group.add(actor.object);
          actors.set(customer.id, actor);
        }
        const world = gridToWorld(customer.position, state.grid);
        const waiting = customer.status === "waiting";
        const offset = waiting ? (customer.id % 3 - 1) * 0.36 : 0;
        actor.object.position.set(world.x + offset, 0, world.z + (waiting ? 0.52 + (customer.id % 2) * 0.22 : 0));
        const moving = customer.route.length > 0 && (customer.status === "walking" || customer.status === "leaving");
        actor.pose(customer.facing, !reducedMotion && moving, false, isCustomerSeated(customer), dt);
      }
      for (const [id, actor] of actors) {
        if (state.customers.some(customer => customer.id === id)) continue;
        actor.dispose();
        actors.delete(id);
      }
    },
    dispose(): void {
      actors.forEach(actor => actor.dispose());
      actors.clear();
      group.removeFromParent();
    },
  };
}

