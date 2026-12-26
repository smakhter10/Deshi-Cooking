import * as THREE from "three";
import { clothPanel, colorMaterial, exportCook, joint, line, loft, oval, part } from "./cook-rig.mjs";

const skin = colorMaterial("Warm skin", 0xaf683c);
const skinLight = colorMaterial("Warm light on skin", 0xbd7448);
const skinShadow = colorMaterial("Warm skin shadow", 0x82442a);
const hair = colorMaterial("Swept black hair", 0x282223);
const hairLight = colorMaterial("Hair highlights", 0x403232);
const kurta = colorMaterial("Teal kurta", 0x205453);
const cuff = colorMaterial("Rolled teal cuffs", 0x33706c);
const seam = colorMaterial("Kurta seams", 0x1e4646);
const trousers = colorMaterial("Charcoal trousers", 0x3d3d3f);
const trouserFold = colorMaterial("Trouser folds", 0x4b4745);
const sole = colorMaterial("Sandal soles", 0x573a2c);
const leather = colorMaterial("Sandal straps", 0x875032);
const apron = colorMaterial("ApronFabric", 0xc28b2e, { side: THREE.DoubleSide });
const binding = colorMaterial("ApronBinding", 0xe1a444, { side: THREE.DoubleSide });
const pocket = colorMaterial("ApronPocket", 0xb27a24, { side: THREE.DoubleSide });
const gamcha = [0x9f3833, 0xc45441, 0xf3c891, 0xe8986b].map((color, i) => colorMaterial("Gamcha" + i, color));

const rig = new THREE.Group();
rig.name = "RatanRig";
const hips = joint(rig, "Hips", 0, 0.644);
const torso = joint(hips, "Torso");
loft(torso, kurta, [[-.032,.132,.086], [.012,.139,.094], [.11,.145,.087], [.25,.162,.097], [.35,.193,.085], [.389,.167,.073], [.415,.069,.051]]);
loft(hips, kurta, [[-.184,.148,.098], [-.158,.155,.108], [-.095,.153,.106], [.016,.144,.093]]);
line(hips, seam, [[-.146,-.177,.041], [0,-.181,.104], [.146,-.177,.041]], .006);
line(torso, seam, [[0,.389,.075],[0,.29,.101],[0,.16,.095]], .008);
for (const y of [.363,.319,.272]) oval(torso, binding, .005,y,.103,.009,.009,.006);
loft(torso, cuff, [[.365,.063,.05], [.408,.083,.058], [.444,.065,.055]]);
oval(torso, skin, 0,.433,0,.065,.073,.061);

const bib = [[.085,.121,.111,.031],[.196,.093,.124,.028],[.295,.073,.119,.018]];
clothPanel(torso, apron, bib);
line(torso, binding, [[-.073,.295,.103], [0,.292,.122], [.073,.295,.103]], .0065);
for (const sign of [-1, 1]) {
  line(torso, binding, [[sign*.069,.291,.105],[sign*.059,.366,.079],[sign*.048,.414,.026],[sign*.061,.403,-.034],[sign*.106,.126,-.091]], .012);
}
clothPanel(hips, apron, [[-.232,.165,.14,.038],[-.174,.158,.14,.039],[-.068,.142,.122,.03],[.087,.122,.11,.027]]);
clothPanel(hips, pocket, [[-.111,.079,.146,.014],[-.085,.085,.148,.015],[.011,.088,.136,.012]]);
line(hips, binding, [[-.087,.012,.126],[0,.005,.139],[.087,.012,.126]], .007);
line(hips, binding, [[-.162,-.225,.106],[0,-.23,.144],[.162,-.225,.106]], .006);
loft(hips, binding, [[.071,.142,.103],[.095,.143,.104]]);
oval(hips, apron, 0,.078,-.105,.032,.025,.022);
line(hips, binding, [[0,.078,-.111],[-.066,.116,-.115],[-.086,.077,-.12],[-.016,.069,-.108]], .011);
line(hips, apron, [[.01,.08,-.112],[.039,-.02,-.116],[.049,-.107,-.115]], .012);
line(hips, binding, [[-.014,.077,-.12],[-.045,-.02,-.115],[-.055,-.079,-.114]], .011);

const head = joint(torso, "Head",0,.447);
loft(head, skin, [[.009,.036,.038,.018],[.029,.081,.066,.022],[.074,.102,.081,.014],[.122,.117,.084,.007],[.186,.111,.092,.001],[.23,.089,.079,-.002],[.25,.016,.019,-.006]], 24);
for (const sign of [-1, 1]) {
  oval(head, skin, sign*.113,.115,-.002,.023,.038,.023);
  oval(head, skinShadow, sign*.128,.117,.008,.008,.021,.012);
}

oval(head, hair, 0,.199,-.026,.122,.089,.094);
oval(head, hair, 0,.122,-.067,.103,.072,.06);
for (let i = 0; i < 6; i++) {
  const tuft = oval(head, i % 2 ? hair : hairLight, -.087+i*.031,.224 + Math.sin(i*.64)*.025,.014,.029,.053,.065);
  tuft.rotation.z = -.38;
  tuft.rotation.x = -.28;
}
for (const sign of [-1,1]) oval(head, hair, sign*.103,.137,-.033,.021,.035,.053);

function checkBand() {
  const cells = 24;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < cells; i++) {
      const points = [];
      for (const [column, level] of [[i,row],[i+1,row],[i,row+1],[i+1,row+1]]) {
        const a = column/cells * Math.PI*2;
        points.push(Math.cos(a)*.123, .156 + level*.013 + Math.cos(a)*.01, Math.sin(a)*.104-.008);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
      geo.setIndex([0,2,1,2,3,1]);
      geo.computeVertexNormals();
      part(head, gamcha[(i%2) + (row%2)*2], geo);
    }
  }
}
checkBand();
oval(head, gamcha[1], -.095,.155,-.075,.029,.022,.037);
for (let tail = 0; tail < 2; tail++) {
  for (let i = 0; i < 5; i++) {
    const strip = part(head, gamcha[(i+tail)%3], new THREE.BoxGeometry(.032,.022,.012),
      -.099 - i*.008 - tail*.018, .147 - i*.019, -.086 - tail*.026 + i*.002);
    strip.rotation.z = -.33 + tail*.12;
  }
}

const upperLeg = .29, lowerLeg = .27;
const arms = [], legs = [];
for (const [i, side] of ["L", "R"].entries()) {
  const sign = i ? 1 : -1;
  const thigh = joint(hips, "Thigh"+side, sign*.087,0,0);
  loft(thigh, trousers, [[-.317,.051,.052],[-.288,.067,.064],[-.165,.079,.071],[-.025,.084,.078],[.033,.057,.05]]);
  const shin = joint(thigh, "Shin"+side,0,-upperLeg,0);
  loft(shin, trousers, [[-.25,.052,.049],[-.234,.062,.053],[-.172,.057,.061],[-.056,.064,.063],[.042,.048,.048]]);
  line(shin, trouserFold, [[-.048,-.223,.043],[0,-.216,.06],[.047,-.224,.036]], .005);
  const foot = joint(shin, "Foot"+side,0,-lowerLeg,0);
  oval(foot, skin,0,.019,.008,.047,.042,.044);
  oval(foot, sole,0,-.064,.038,.053,.016,.087);
  oval(foot, skin,0,-.043,.045,.048,.023,.077);
  line(foot, leather, [[-.043,-.042,.059],[0,-.015,.036],[.043,-.04,.059]], .012);
  line(foot, leather, [[-.045,-.035,.071],[0,-.016,.08],[.045,-.035,.071]], .010);
  legs.push({thigh, shin, foot});

  const arm = joint(torso, "UpperArm"+side,sign*.173,.344,0);
  loft(arm, kurta, [[-.134,.036,.041],[-.111,.055,.049],[-.041,.066,.061],[.013,.064,.058],[.042,.037,.036]]);
  loft(arm, cuff, [[-.151,.048,.046],[-.121,.052,.052],[-.103,.051,.048]]);
  loft(arm, skin, [[-.196,.029,.031],[-.178,.039,.033],[-.114,.042,.039]]);
  const elbow = joint(arm, "Forearm"+side,0,-.182,0);
  oval(elbow, skin,0,-.010,0,.038,.047,.036);
  loft(elbow, skin, [[-.174,.022,.022],[-.144,.03,.027],[-.059,.038,.034],[.03,.027,.029]]);
  const hand = joint(elbow, "Hand"+side,0,-.166,0);
  oval(hand, skin,0,-.026,.001,.032,.048,.026);
  oval(hand, skinLight,-sign*.022,-.023,.021,.018,.029,.016);
  line(hand, skinShadow, [[-.017,-.054,.02],[.001,-.065,.021],[.017,-.054,.017]], .0035);
  if (side === "R") joint(hand, "MugGrip", -.032,-.059,.027);
  arms.push({ arm, elbow, hand, sign });
}

await exportCook(rig, { torso, head, arms, legs, upperLeg, lowerLeg }, new URL("../public/assets/models/ratan.glb", import.meta.url));
console.log("Exported Ratan with four animation clips and a mug grip.");
