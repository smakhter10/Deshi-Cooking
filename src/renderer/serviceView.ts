import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import type { RunState } from "../core/run";
import { CUSTOMER_MEAL_SECONDS, CUSTOMER_SIP_END, customerGlass, isCustomerSeated } from "../core/service";
import type { GuestDrinkPose, GuestModels, GuestRenderer } from "./guestModels";
import type { GuestGlassMotion } from "./itemView";
import { cssPalette } from "./clothingPalette";

function drinkMotion(secondsLeft: number): (GuestDrinkPose & { lift: number; tilt: number }) | undefined {
  const elapsed = CUSTOMER_MEAL_SECONDS - secondsLeft;
  if (elapsed < 0.08 || elapsed >= 2.99) return undefined;
  const smooth = THREE.MathUtils.smoothstep;
  const raise = smooth(elapsed, 0.41, 0.91) - smooth(elapsed, 2.23, 2.72);
  const lift = smooth(elapsed, 0.16, 0.48) - smooth(elapsed, 2.65, 2.97);
  const tilt = 0.47 * (smooth(elapsed, 0.87, 1.19) - smooth(elapsed, CUSTOMER_SIP_END - 0.16, 2.31));
  const reach = smooth(elapsed, 0.08, 0.31) - smooth(elapsed, 2.76, 2.99);
  return { reach, raise, lift, tilt };
}

export function createServiceView(models: GuestModels) {
  const group = new THREE.Group();
  const actors = new Map<number, GuestRenderer>();
  const glasses = new Map<string, GuestGlassMotion>();
  return {
    group,
    sync(state: RunState, dt: number, reducedMotion: boolean): ReadonlyMap<string, GuestGlassMotion> {
      glasses.clear();
      for (const customer of state.customers) {
        let actor = actors.get(customer.id);
        const spawned = actor === undefined;
        if (!actor) {
          const guest = customer.id % 2 === 0 ? "guest-indigo" : "guest-ochre";
          const colorIndex = Math.floor(customer.id / 2) % 3 + 1;
          const color = guest === "guest-ochre" ? cssPalette("--guest-shirt-" + colorIndex) : undefined;
          actor = models.create(guest, color);
          group.add(actor.object);
          actors.set(customer.id, actor);
        }
        const world = gridToWorld(customer.position, state.grid);
        const waiting = customer.status === "waiting";
        const offset = waiting ? (customer.id % 3 - 1) * 0.36 : 0;
        const x = world.x + offset;
        const z = world.z + (waiting ? 0.52 + (customer.id % 2) * 0.22 : 0);
        const travel = spawned ? 0 : Math.hypot(x - actor.object.position.x, z - actor.object.position.z);
        actor.object.position.set(x, 0, z);
        const moving = customer.route.length > 0 && (customer.status === "walking" || customer.status === "leaving");
        const glass = !reducedMotion && customer.status === "eating" ? customerGlass(state, customer) : undefined;
        const drink = glass ? drinkMotion(customer.eatingTime) : undefined;
        actor.pose(customer.facing, travel, moving, isCustomerSeated(customer), dt, reducedMotion, drink);
        if (glass && drink && drink.lift > 0) {
          glasses.set(glass.id, {
            position: actor.glassPosition(new THREE.Vector3()),
            lift: drink.lift, tilt: drink.tilt, facing: customer.facing,
          });
        }
      }
      for (const [id, actor] of actors) {
        if (state.customers.some(customer => customer.id === id)) continue;
        actor.dispose();
        actors.delete(id);
      }
      return glasses;
    },
    dispose(): void {
      actors.forEach(actor => actor.dispose());
      actors.clear();
      glasses.clear();
      group.removeFromParent();
    },
  };
}

