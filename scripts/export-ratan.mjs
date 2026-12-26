import * as THREE from "three";
import { clothPanel, colorMaterial, exportCook, joint, line, loft, oval, part } from "./cook-rig.mjs";

const skin = colorMaterial("Warm skin", 0xaf683c);
const skinLight = colorMaterial("Warm light on skin", 0xbd7448);
const skinShadow = colorMaterial("Warm skin shadow", 0x82442a);
const hair = colorMaterial("Dark brown hair", 0x2c211d);
const hairLight = colorMaterial("Warm curl highlights", 0x382820);
const kurta = colorMaterial("Teal kurta", 0x215254);
const cuff = colorMaterial("Rolled teal cuffs", 0x33706c);
const seam = colorMaterial("Kurta seams", 0x1e4646);
const trousers = colorMaterial("Charcoal trousers", 0x3d3d3f);
const trouserFold = colorMaterial("Trouser folds", 0x4b4745);
const sole = colorMaterial("Sandal soles", 0x443127);
const leather = colorMaterial("Sandal straps", 0x64412d);
const apron = colorMaterial("ApronFabric", 0xc28b2e, { side: THREE.DoubleSide });
const binding = colorMaterial("ApronBinding", 0xe1a444, { side: THREE.DoubleSide });
const pocket = colorMaterial("ApronPocket", 0xb27a24, { side: THREE.DoubleSide });
const gamcha = [0xaf342e, 0xd78a74, 0xdf937e, 0xffdfb6].map((color, i) => colorMaterial("Gamcha" + i, color, { side: THREE.DoubleSide }));

const rig = new THREE.Group();
rig.name = "RatanRig";
const hips = joint(rig, "Hips", 0, 0.644);
const torso = joint(hips, "Torso");
loft(torso, kurta, [[-.032,.132,.086], [.012,.139,.094], [.11,.145,.087], [.25,.158,.097], [.33,.176,.088], [.365,.159,.080], [.395,.114,.064], [.415,.067,.051]], 24);
loft(hips, kurta, [[-.184,.148,.098], [-.158,.155,.108], [-.095,.153,.106], [.016,.144,.093]]);
line(hips, seam, [[-.146,-.177,.041], [0,-.181,.104], [.146,-.177,.041]], .006);
line(torso, seam, [[0,.389,.075],[0,.29,.101],[0,.16,.095]], .008);
for (const y of [.374,.351]) oval(torso, cuff, .005,y,.103,.006,.006,.004);
loft(torso, cuff, [[.365,.063,.05], [.408,.083,.058], [.444,.065,.055]]);
oval(torso, skin, 0,.433,0,.065,.073,.061);

const bib = [[.075,.127,.121,.024],[.154,.116,.126,.026],[.24,.102,.130,.025],[.293,.096,.126,.020]];
clothPanel(torso, apron, bib, 8);
line(torso, binding, [[-.096,.293,.106],[-.048,.293,.121],[0,.293,.126],[.048,.293,.121],[.096,.293,.106]], .0045);
for (const sign of [-1, 1]) {
  line(torso, binding, [[sign*.092,.291,.109],[sign*.085,.363,.078],[sign*.067,.411,.024],[sign*.075,.397,-.040],[sign*.108,.121,-.093]], .010);
}
// The lower apron pivots at the waist so the moving thigh can clear its hem.
const apronFlap = joint(hips, "ApronFlap", 0,.083,.103);
clothPanel(apronFlap, apron, [[-.252,.135,.120,.026],[-.241,.149,.116,.028],[-.198,.152,.097,.028],[-.127,.145,.070,.024],[-.064,.134,.037,.024],[.006,.126,.018,.018]], 8);
clothPanel(apronFlap, pocket, [[-.176,.053,.096,.010],[-.170,.069,.093,.012],[-.151,.078,.086,.014],[-.087,.080,.065,.010],[-.079,.078,.063,.010]], 8);
line(apronFlap, binding, [[-.078,-.079,.054],[-.039,-.081,.063],[0,-.083,.065],[.039,-.081,.063],[.078,-.079,.054]], .0045);
line(apronFlap, binding, [[-.148,-.241,.090],[-.134,-.252,.094],[-.068,-.252,.113],[0,-.252,.120],[.068,-.252,.113],[.134,-.252,.094],[.148,-.241,.090]], .004);
loft(hips, binding, [[.071,.142,.103],[.095,.143,.104]]);
oval(hips, apron, 0,.078,-.105,.032,.025,.022);
line(hips, binding, [[0,.078,-.111],[-.066,.116,-.115],[-.086,.077,-.12],[-.016,.069,-.108]], .011);
line(hips, apron, [[.01,.08,-.112],[.039,-.02,-.116],[.049,-.107,-.115]], .012);
line(hips, binding, [[-.014,.077,-.12],[-.045,-.02,-.115],[-.055,-.079,-.114]], .011);

const head = joint(torso, "Head",0,.447);
loft(head, skin, [[.004,.029,.033,.014],[.014,.061,.051,.018],[.034,.081,.069,.016],[.060,.100,.081,.013],[.092,.109,.087,.009],[.129,.115,.090,.005],[.168,.113,.092,0],[.202,.104,.089,-.004],[.231,.083,.073,-.009],[.253,.019,.022,-.013]], 32);
for (const sign of [-1, 1]) {
  oval(head, skin, sign*.113,.115,-.002,.023,.038,.023);
  oval(head, skinShadow, sign*.128,.117,.008,.008,.021,.012);
}

oval(head, hair, 0,.196,-.027,.121,.076,.097);
oval(head, hair, 0,.122,-.066,.099,.072,.058);
// Rounded, overlapping curls break up the helmet-like hair outline.
for (const [i, [x,y,z,w,h,d,angle]] of [
  [-.088,.218,.043,.037,.036,.047,.38],[-.050,.244,.052,.039,.041,.047,-.29],
  [-.008,.249,.046,.044,.043,.047,-.39],[.039,.242,.044,.040,.039,.049,.33],
  [.080,.218,.035,.036,.037,.049,.49],[-.084,.233,-.026,.042,.035,.055,-.51],
  [-.033,.256,-.034,.044,.040,.051,.38],[.025,.254,-.040,.042,.038,.054,-.36],
  [.077,.230,-.030,.041,.039,.055,.42],[-.028,.223,-.081,.046,.043,.049,-.21],
  [.030,.217,-.085,.046,.043,.048,.31],
].entries()) {
  const curl = oval(head, i % 3 === 1 ? hairLight : hair, x,y,z,w,h,d);
  curl.rotation.z = angle;
  curl.rotation.x = -.28;
}
for (const sign of [-1,1]) oval(head, hair, sign*.105,.131,-.037,.019,.031,.049);

function checkBand() {
  const cells = 32;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < cells; i++) {
      const points = [];
      for (const [column, level] of [[i,row],[i+1,row],[i,row+1],[i+1,row+1]]) {
        const a = column/cells * Math.PI*2;
        points.push(Math.cos(a)*(.126 + Math.sin(level/4*Math.PI)*.003), .148 + level*.014 + Math.cos(a)*.006, Math.sin(a)*(.119 + Math.sin(level/4*Math.PI)*.003)-.005);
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
oval(head, gamcha[0], -.095,.165,-.101,.030,.023,.028);
for (const side of [-1, 1]) {
  const startX = -.103 + side*.012;
  const width = side === -1 ? .041 : .045;
  const rows = 5;
  const cloth = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows;
    return [
      startX + side*t*.025 - t*.025, .167 - t*(side === -1 ? .087 : .107),
      -.098 - t*.021 - side*.006, width*(1-.30*t),
    ];
  });
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < 2; col++) {
      const points = [[row,col],[row,col+1],[row+1,col],[row+1,col+1]].flatMap(([y,x]) => {
        const [cx,cy,cz,w] = cloth[y];
        return [cx + (x - 1)*w/2, cy + (x-1)*.004, cz - (x-1)*.006];
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1], 2));
      geo.setIndex([0,1,2,1,3,2]);
      geo.computeVertexNormals();
      part(head, gamcha[(row%2)*2 + col], geo);
    }
  }
}

const upperLeg = .29, lowerLeg = .27;
const arms = [], legs = [];
for (const [i, side] of ["L", "R"].entries()) {
  const sign = i ? 1 : -1;
  const thigh = joint(hips, "Thigh"+side, sign*.087,0,0);
  loft(thigh, trousers, [[-.317,.051,.052],[-.288,.067,.064],[-.165,.079,.071],[-.025,.084,.078],[.033,.057,.05]]);
  const shin = joint(thigh, "Shin"+side,0,-upperLeg,0);
  loft(shin, trousers, [[-.259,.044,.044],[-.234,.053,.051],[-.172,.059,.058],[-.056,.063,.061],[.042,.048,.048]], 20);
  loft(shin, trouserFold, [[-.258,.047,.046],[-.253,.053,.051],[-.229,.055,.054],[-.223,.052,.052]], 20);
  const foot = joint(shin, "Foot"+side,0,-lowerLeg,0);
  oval(foot, skin,0,.019,.008,.047,.042,.044);
  oval(foot, sole,0,-.065,.039,.053,.015,.087);
  oval(foot, skin,0,-.042,.043,.047,.022,.077);
  line(foot, leather, [[-.043,-.048,.060],[-.031,-.022,.057],[0,-.016,.054],[.032,-.023,.056],[.044,-.047,.057]], .017);
  legs.push({thigh, shin, foot});

  const arm = joint(torso, "UpperArm"+side,sign*.173,.344,0);
  oval(arm, kurta, -sign*.020,.010,0,.060,.049,.052);
  loft(arm, kurta, [[-.139,.039,.041],[-.110,.049,.050],[-.045,.057,.057],[-.007,.059,.056],[.023,.048,.049],[.044,.028,.030],[.053,.014,.016]], 24);
  loft(arm, cuff, [[-.151,.037,.040],[-.147,.046,.049],[-.126,.051,.052],[-.112,.049,.050]], 20);
  loft(arm, skin, [[-.196,.029,.031],[-.178,.039,.033],[-.114,.042,.039]]);
  const elbow = joint(arm, "Forearm"+side,0,-.182,0);
  oval(elbow, skin,0,-.010,0,.038,.047,.036);
  loft(elbow, skin, [[-.174,.022,.022],[-.144,.03,.027],[-.059,.038,.034],[.03,.027,.029]]);
  const hand = joint(elbow, "Hand"+side,0,-.166,0);
  oval(hand, skin,0,-.023,.001,.032,.046,.026);
  oval(hand, skinLight,-sign*.022,-.023,.021,.018,.029,.016);

  if (side === "R") joint(hand, "MugGrip", -.032,-.059,.027);
  arms.push({ arm, elbow, hand, sign });
}

await exportCook(rig, { torso, head, apronFlap, arms, legs, upperLeg, lowerLeg }, new URL("../public/assets/models/ratan.glb", import.meta.url));
console.log("Exported Ratan with four animation clips and a mug grip.");
