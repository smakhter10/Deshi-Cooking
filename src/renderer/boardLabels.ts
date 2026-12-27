import * as THREE from "three";
import { gridToWorld } from "../core/coords";
import { getPhaseDuration, getPhaseProgress, type CookingCatalog } from "../core/cooking";
import { getContainerContents, getItemsOnObject } from "../core/items";
import { dishwareAtSink, dishwareNeedsWash, washDuration, type RunState } from "../core/run";
import { customerMood, customerPatienceFraction } from "../core/service";
import type { Position } from "../core/types";
import { foodArt, glassArt } from "../data/art";
import { ITEMS } from "../data/demo";
import { createTranslator, type Language } from "../ui/language";
import type { ItemView } from "./itemView";

const PHASES = { preparing: "Heating", cooking: "Brewing", ready: "Ready", burning: "Burning", burnt: "Burnt" };

function glassIcon(dirty: boolean): HTMLImageElement {
  const icon = document.createElement("img");
  icon.src = glassArt(dirty);
  icon.alt = "";
  return icon;
}

export function createBoardIndicators(root: HTMLElement, canvas: HTMLCanvasElement, camera: THREE.Camera, language: () => Language) {
  const t = createTranslator(language);
  const nodes = new Map<string, HTMLElement>();
  const vector = new THREE.Vector3();

  const itemWorld = new THREE.Vector3();
  function sync(state: RunState, catalog: CookingCatalog, active: boolean, items: ItemView, liftedObject?: string): void {
    const locale = language();
    const seen = new Set<string>();
    const bounds = canvas.getBoundingClientRect();

    function badgeAtWorld(id: string, cssClass: string, x: number, y: number, z: number): HTMLElement {
      let label = nodes.get(id);
      if (!label) {
        label = document.createElement("div");
        label.className = cssClass;
        root.append(label);
        nodes.set(id, label);
      }
      seen.add(id);
      vector.set(x, y, z).project(camera);
      label.style.left = (bounds.left + (vector.x + 1) * bounds.width / 2) + "px";
      label.style.top = (bounds.top + (1 - vector.y) * bounds.height / 2) + "px";
      return label;
    }

    function badge(id: string, cssClass: string, position: Position, height: number): HTMLElement {
      const world = gridToWorld(position, state.grid);
      return badgeAtWorld(id, cssClass, world.x, height, world.z);
    }

    if (active) {
      for (const customer of state.customers) {
        const mood = customerMood(customer, state.practice);
        if (mood === "impatient") {
          const cloud = badge("queue-" + customer.id, "queue-anger-cloud", customer.position, 1.53);
          if (!cloud.firstChild) {
            cloud.setAttribute("role", "img");
            const face = document.createElement("span");
            face.className = "queue-anger-face";
            face.setAttribute("aria-hidden", "true");
            face.append(document.createElement("i"), document.createElement("i"));
            cloud.append(face);
          }
          if (cloud.dataset.locale !== locale) {
            cloud.dataset.locale = locale;
            cloud.setAttribute("aria-label", t("Impatient customer"));
          }
        }
        if (customer.status !== "ordering") continue;
        const label = badge("guest-" + customer.id, "order-bubble", customer.position, 1.29);
        const signature = locale + customer.dish;
        if (label.dataset.sprite !== signature) {
          label.dataset.sprite = signature;
          const icon = document.createElement("img");
          icon.src = foodArt(customer.dish);
          icon.alt = t(ITEMS.dishes[customer.dish].label);
          const patienceBar = document.createElement("i");
          patienceBar.className = "bubble-patience";
          patienceBar.setAttribute("aria-hidden", "true");
          const steam = document.createElement("span");
          steam.className = "anger-steam";
          steam.setAttribute("aria-hidden", "true");
          steam.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
          label.replaceChildren(icon, patienceBar, steam);
        }
        const fraction = customerPatienceFraction(customer);
        label.style.setProperty("--remaining", Math.round(fraction * 100) + "%");
        label.classList.toggle("timed", !state.practice);
        label.classList.toggle("urgent", mood === "angry");
      }

      for (const appliance of state.appliances) {
        const object = state.grid.objects[appliance.objectId];
        if (!object || object.id === liftedObject) continue;
        if (appliance.state === "idle") {
          const pot = getItemsOnObject(state, object.id).find(item => item.kind === "container");
          const ingredients = pot ? getContainerContents(state, pot.id).filter(item => item.kind === "ingredient") : [];
          if (!ingredients.length) continue;
          const label = badge("loaded-" + object.id, "station-load", object.position, 1.11);
          const signature = locale + ingredients.map(item => item.type).join(",");
          if (label.dataset.sprite === signature) continue;
          label.dataset.sprite = signature;
          label.replaceChildren(...ingredients.map(item => {
            const image = document.createElement("img");
            image.src = foodArt(item.type);
            image.alt = t(ITEMS.ingredients[item.type].label);
            return image;
          }));
          continue;
        }
        const recipe = appliance.processId ? catalog[appliance.processId] : undefined;
        if (!recipe?.resultDish) continue;
        const label = badge("brew-" + object.id, "station-progress", object.position, 1.25);
        const phase = appliance.state;
        const signature = locale + phase + recipe.resultDish;
        if (label.dataset.sprite !== signature) {
          label.dataset.sprite = signature;
          label.dataset.phase = phase;
          const icon = document.createElement("img");
          icon.src = foodArt(recipe.resultDish);
          icon.alt = t(ITEMS.dishes[recipe.resultDish].label);
          const message = document.createElement("strong");
          message.textContent = t(PHASES[phase]);
          const body = document.createElement("span");
          body.append(message, document.createElement("i"));
          label.replaceChildren(icon, body);
        }
        const progress = getPhaseProgress(recipe, phase, appliance.elapsed);
        const fraction = phase === "ready" || phase === "burning" ? 1 - progress
          : phase === "preparing" || phase === "cooking"
            ? ((phase === "preparing" ? 0 : recipe.preparationDuration) + appliance.elapsed)
              / (recipe.preparationDuration + getPhaseDuration(recipe, "cooking"))
            : 0;
        label.style.setProperty("--progress", Math.round(fraction * 100) + "%");
      }

      for (const object of Object.values(state.grid.objects)) {
        if (object.id === liftedObject || object.type !== "wash_station") continue;
        const dishware = dishwareAtSink(state, object.id);
        if (!dishware) continue;
        const wash = state.washing?.sinkId === object.id ? state.washing : undefined;
        const label = badge("wash-" + object.id, "station-progress sink-progress", object.position, 1.25);
        const phase = wash?.active ? "washing" : dishwareNeedsWash(state, dishware) ? "paused" : "ready";
        const signature = locale + phase + dishware.type;
        if (label.dataset.sprite !== signature) {
          label.dataset.sprite = signature;
          label.dataset.phase = phase;
          const icon = dishware.type === "cup" ? glassIcon(phase !== "ready") : document.createElement("b");
          if (dishware.type !== "cup") icon.className = "wash-drop";
          const body = document.createElement("span");
          const message = document.createElement("strong");
          message.textContent = t(phase === "washing" ? "Washing" : phase === "paused" ? "Hold to wash" : "Clean");
          body.append(message, document.createElement("i"));
          label.replaceChildren(icon, body);
        }
        const percent = wash ? Math.min(99, Math.floor(wash.elapsed / washDuration(state) * 100)) : phase === "ready" ? 100 : 0;
        label.style.setProperty("--progress", percent + "%");
      }

      for (const object of Object.values(state.grid.objects)) {
        if (object.type !== "table" || object.id === liftedObject) continue;
        for (const item of getItemsOnObject(state, object.id)) {
          if (item.kind !== "container" || !item.dirty || !items.positionOf(item.id, itemWorld)) continue;
          const label = badgeAtWorld("dirty-" + item.id, "dirty-glass-badge", itemWorld.x, itemWorld.y + 0.29, itemWorld.z);
          if (label.dataset.locale !== locale) {
            label.dataset.locale = locale;
            label.title = t("Dirty {item}", { item: t(ITEMS.containers[item.type].label).toLowerCase() });
            label.replaceChildren(item.type === "cup" ? glassIcon(true) : document.createElement("i"));
          }
        }
      }
    }
    for (const [id, node] of nodes) {
      if (!seen.has(id)) {
        node.remove();
        nodes.delete(id);
      }
    }
  }

  return { sync, dispose: () => { nodes.clear(); root.replaceChildren(); } };
}

