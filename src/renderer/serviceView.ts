import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import type { RunState } from "../core/run";
import { CUSTOMER_MEAL_SECONDS, CUSTOMER_SIP_END, customerGlass, customerMood, isCustomerSeated } from "../core/service";
import type { GameState, ItemState } from "../core/types";
import type { GuestDrinkPose, GuestModels, GuestRenderer } from "./guestModels";
import type { GuestGlassMotion } from "./itemView";
import { cssPalette } from "./clothingPalette";

type RestingPosition = (state: GameState, item: ItemState, target: THREE.Vector3) => boolean;
type GuestActor = { view: GuestRenderer; previous: THREE.Vector3; seat?: THREE.Vector3 };

function drinkMotion(secondsLeft: number, reducedMotion: boolean): (GuestDrinkPose & { lift: number; tilt: number; contact: number }) | undefined {
  const elapsed = CUSTOMER_MEAL_SECONDS - secondsLeft;
  if (elapsed < 0.08 || elapsed >= 2.99) return undefined;
  const smooth = THREE.MathUtils.smoothstep;
  const raise = smooth(elapsed, 0.43, 0.91) - smooth(elapsed, 2.18, 2.64);
  const lift = smooth(elapsed, 0.30, 0.42) - smooth(elapsed, 2.71, 2.83);
  const tilt = (reducedMotion ? .24 : .42) * (smooth(elapsed, 0.87, 1.19) - smooth(elapsed, CUSTOMER_SIP_END - 0.16, 2.31));
  const reach = smooth(elapsed, 0.08, 0.31) - smooth(elapsed, 2.76, 2.99);
  const touchDown = smooth(elapsed, 2.33, 2.70) * (1 - smooth(elapsed, 2.83, 2.96));
  const pickup = smooth(elapsed, .08, .27) * (1 - smooth(elapsed, .33, .52));
  return { reach, raise, lift, tilt, contact: Math.max(pickup, touchDown) };
}

export function createServiceView(models: GuestModels, restingPosition: RestingPosition) {
  const group = new THREE.Group();
  const actors = new Map<number, GuestActor>();
  const glasses = new Map<string, GuestGlassMotion>();
  const glassRest = new THREE.Vector3();
  return {
    group,
    sync(state: RunState, dt: number, reducedMotion: boolean): ReadonlyMap<string, GuestGlassMotion> {
      glasses.clear();
      for (const customer of state.customers) {
        let actor = actors.get(customer.id);
        const { x, z } = gridToWorld(customer.position, state.grid);
        if (!actor) {
          const guest = customer.id % 2 === 0 ? "guest-indigo" : "guest-ochre";
          const colorIndex = Math.floor(customer.id / 2) % 3 + 1;
          const color = guest === "guest-ochre" ? cssPalette("--guest-shirt-" + colorIndex) : [undefined, "#79465a", "#32686b"][colorIndex - 1];
          const view = models.create(guest, color, (customer.id * .23) % 1);
          actor = { view, previous: new THREE.Vector3(x, 0, z) };
          group.add(view.object);
          actors.set(customer.id, actor);
        }
        const travel = Math.hypot(x - actor.previous.x, z - actor.previous.z);
        actor.previous.set(x, 0, z);
        const object = actor.view.object;
        object.position.copy(actor.previous);
        const moving = customer.route.length > 0 && (customer.status === "walking" || customer.status === "leaving");
        const glass = customer.status === "eating" ? customerGlass(state, customer) : undefined;
        const drink = glass ? drinkMotion(customer.eatingTime, reducedMotion) : undefined;
        const seated = isCustomerSeated(customer);
        const seatBlend = actor.view.pose(customer.facing, travel, moving, seated, dt, reducedMotion, drink);
        if (seated) (actor.seat ??= new THREE.Vector3()).copy(object.position);
        else if (actor.seat && seatBlend > 0) object.position.lerp(actor.seat, seatBlend);
        else actor.seat = undefined;
        actor.view.showAnger(customerMood(customer, state.practice) === "angry", dt, reducedMotion);
        if (glass && drink && restingPosition(state, glass, glassRest)) actor.view.reachForGlass(glassRest, drink.contact);
        if (glass && drink && drink.lift > 0) {
          glasses.set(glass.id, {
            position: actor.view.glassPosition(new THREE.Vector3()),
            lift: drink.lift, tilt: drink.tilt, facing: object.rotation.y,
          });
        }
      }
      for (const [id, actor] of actors) {
        if (state.customers.some(customer => customer.id === id)) continue;
        actor.view.dispose();
        actors.delete(id);
      }
      return glasses;
    },
    dispose(): void {
      actors.forEach(actor => actor.view.dispose());
      actors.clear();
      glasses.clear();
      group.removeFromParent();
    },
  };
}

