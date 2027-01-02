import { Quaternion, Vector3, type Object3D } from "three";

/** A short visual-only two-joint adjustment for the models' rigid arm chains. */
export class ArmContact {
  private readonly joints: Object3D[];
  private readonly original = [new Quaternion(), new Quaternion(), new Quaternion()];
  private readonly upper = new Vector3();
  private readonly lower = new Vector3();
  private readonly hand = new Vector3();
  private readonly axis = new Vector3();
  private readonly elbow = new Vector3();
  private readonly destination = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly wristRotation = new Quaternion();
  private changed = false;

  constructor(private readonly shoulder: Object3D, private readonly forearm: Object3D, private readonly wrist: Object3D) {
    this.joints = [shoulder, forearm, wrist];
  }

  reset(): void {
    if (!this.changed) return;
    this.joints.forEach((joint, index) => joint.quaternion.copy(this.original[index]!));
    this.changed = false;
  }

  reach(target: Vector3, weight: number): void {
    if (weight <= .001) return;
    this.joints.forEach((joint, index) => this.original[index]!.copy(joint.quaternion));
    this.changed = true;
    this.shoulder.getWorldPosition(this.upper);
    this.forearm.getWorldPosition(this.lower);
    this.wrist.getWorldPosition(this.hand);
    this.wrist.getWorldQuaternion(this.wristRotation);
    this.destination.copy(this.hand).lerp(target, weight);
    const upperLength = this.upper.distanceTo(this.lower);
    const lowerLength = this.lower.distanceTo(this.hand);
    this.axis.subVectors(this.destination, this.upper);
    const distance = Math.min(upperLength + lowerLength - .001,
      Math.max(Math.abs(upperLength - lowerLength) + .001, this.axis.length()));
    this.axis.normalize();
    this.elbow.subVectors(this.lower, this.upper);
    this.elbow.addScaledVector(this.axis, -this.elbow.dot(this.axis));
    if (this.elbow.lengthSq() < 1e-8) {
      this.elbow.set(0, 1, 0).addScaledVector(this.axis, -this.axis.y);
    }
    const along = (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
    this.elbow.normalize().multiplyScalar(bend).add(this.upper).addScaledVector(this.axis, along);
    this.destination.copy(this.upper).addScaledVector(this.axis, distance);

    this.aim(this.shoulder, this.from.subVectors(this.lower, this.upper), this.to.subVectors(this.elbow, this.upper));
    this.forearm.getWorldPosition(this.lower);
    this.wrist.getWorldPosition(this.hand);
    this.aim(this.forearm, this.from.subVectors(this.hand, this.lower), this.to.subVectors(this.destination, this.lower));
    this.wrist.parent!.getWorldQuaternion(this.parentRotation);
    this.wrist.quaternion.copy(this.parentRotation.invert().multiply(this.wristRotation));
  }

  private aim(joint: Object3D, from: Vector3, to: Vector3): void {
    this.rotation.setFromUnitVectors(from.normalize(), to.normalize());
    joint.parent!.getWorldQuaternion(this.parentRotation);
    this.rotation.multiply(this.parentRotation).premultiply(this.parentRotation.invert());
    joint.quaternion.premultiply(this.rotation);
  }
}

export function findArmContact(model: Object3D, side: "L" | "R"): ArmContact | undefined {
  const shoulder = model.getObjectByName("UpperArm" + side);
  const forearm = model.getObjectByName("Forearm" + side);
  const wrist = model.getObjectByName("Hand" + side);
  return shoulder && forearm && wrist ? new ArmContact(shoulder, forearm, wrist) : undefined;
}
