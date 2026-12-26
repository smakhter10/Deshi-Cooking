import * as THREE from "three";
import { clothPanel, colorMaterial, exportCook, joint, line, loft, oval, part } from "./cook-rig.mjs";

const skin = colorMaterial("Warm brown skin", 0xb97447);
const skinLight = colorMaterial("Warm skin highlights", 0xc58455);
const skinShadow = colorMaterial("Warm skin shadow", 0x84422e);
const hair = colorMaterial("Black braided hair", 0x282125);
const hairHighlight = colorMaterial("Warm hair highlights", 0x3c2a28);
const gold = colorMaterial("Small gold earrings", 0xeac47a, { metalness: .25 });
const kurti = colorMaterial("Plum kurti", 0x7c344b);
const piping = colorMaterial("Rose piping", 0xa65362);
const kurtiShadow = colorMaterial("Plum kurti seams", 0x64293d);
const salwar = colorMaterial("Deep plum salwar", 0x553247);
const trouserFold = colorMaterial("Plum ankle gathers", 0x673c52);
const sole = colorMaterial("Sandal soles", 0x54352a);
const leather = colorMaterial("Sandal straps", 0x843e22);
const apron = colorMaterial("ApronFabric", 0x828d70, { side: THREE.DoubleSide });
const binding = colorMaterial("ApronBinding", 0x939d81, { side: THREE.DoubleSide });
const pocket = colorMaterial("ApronPocket", 0x4a606d, { side: THREE.DoubleSide });
const apronEdge = colorMaterial("Apron slate edging", 0x4b6167);
const gamcha = [0x344a73, 0x6b86ad, 0xf2dfbb, 0x9caabd].map((color, i) =>
  colorMaterial("BlueGamcha" + i, color, { side: THREE.DoubleSide }));

const rig = new THREE.Group();
rig.name = "MiliRig";
rig.scale.setScalar(.96);
const hips = joint(rig, "Hips", 0, .644);
const torso = joint(hips, "Torso");

// The long kurti, small neckline placket and inset slate trim follow the sprite.
loft(torso, kurti, [[-.026,.123,.086],[.04,.115,.077],[.137,.112,.079],[.252,.137,.093],[.329,.159,.080],[.354,.145,.073],[.377,.104,.057],[.396,.057,.044]],24);
loft(hips, kurti, [[-.262,.149,.115],[-.238,.158,.119],[-.169,.152,.108],[-.064,.137,.093],[.034,.122,.082]]);
line(hips, piping, [[-.149,-.245,.046],[-.09,-.257,.104],[0,-.259,.12],[.09,-.256,.102],[.149,-.245,.045]], .005);
line(hips, kurtiShadow, [[-.13,-.079,.074],[-.145,-.148,.078],[-.151,-.222,.079]], .005);
line(hips, kurtiShadow, [[.13,-.085,.073],[.145,-.158,.081],[.151,-.224,.077]], .005);
oval(torso, skin, 0,.416,.001,.057,.068,.054);
line(torso, piping, [[-.077,.36,.063],[-.039,.327,.083],[0,.319,.093],[.039,.327,.083],[.077,.36,.063]], .007);
for (const y of [.301,.274]) oval(torso, gold, 0,y,.098,.0046,.0046,.003);

const bib = [[.081,.113,.106,.024],[.174,.087,.117,.021],[.272,.081,.109,.022],[.282,.085,.108,.022]];
clothPanel(torso, apron, bib, 8);
line(torso, apronEdge, [[-.083,.281,.091],[-.047,.271,.105],[0,.270,.112],[.047,.271,.105],[.083,.281,.091]], .008);
for (const sign of [-1,1]) {
  line(torso, apronEdge, [[sign*.081,.274,.09],[sign*.074,.343,.064],[sign*.072,.364,.015],[sign*.080,.351,-.049],[sign*.106,.1,-.078]], .014);
  line(torso, binding, [[sign*.075,.278,.098],[sign*.070,.343,.071],[sign*.067,.362,.018]], .0075);
}
// Hinge the lower apron at the waist so it follows the stride.
const apronFlap = joint(hips, "ApronFlap", 0,.071,.103);
const skirt = [[-.294,.135,.121,.026],[-.284,.148,.119,.027],[-.222,.149,.110,.026],
  [-.140,.138,.077,.023],[-.063,.125,.044,.021],[.006,.117,.013,.019]];
clothPanel(apronFlap, apron, skirt, 8);
const apronEdgePoints = skirt.map(([y,x,z,curve]) => [x,y,z-curve]);
line(apronFlap, apronEdge, [...apronEdgePoints.slice().reverse().map(([x,y,z]) => [-x,y,z]),
  [-.068,-.294,.114],[0,-.294,.121],[.068,-.294,.114],...apronEdgePoints], .004);
clothPanel(apronFlap, pocket, [[-.208,.058,.119,.008],[-.201,.071,.116,.010],
  [-.184,.078,.109,.014],[-.118,.079,.087,.010]], 8);
line(apronFlap, binding, [[-.078,-.118,.079],[-.038,-.121,.087],[0,-.123,.090],
  [.038,-.121,.087],[.078,-.118,.079]], .004);
loft(hips, binding, [[.053,.123,.091],[.080,.126,.093]]);
oval(hips, apron, 0,.062,-.096,.027,.020,.019);
for (const sign of [-1,1]) {
  line(hips, binding, [[sign*.012,.061,-.104],[sign*.049,.083,-.108],[sign*.076,.045,-.111],[sign*.023,.042,-.106]], .012);
  line(hips, apron, [[sign*.012,.054,-.108],[sign*.033,-.026,-.115],[sign*.054,-.11,-.115]], .011);
}

const head = joint(torso, "Head",0,.423);
loft(head, skin, [[.007,.028,.033,.025],[.020,.057,.048,.026],[.039,.075,.062,.024],[.066,.089,.073,.020],[.100,.101,.082,.012],[.139,.105,.089,.003],[.172,.102,.089,-.005],[.199,.090,.083,-.010],[.224,.070,.070,-.013],[.242,.016,.018,-.014]], 32);
for (const sign of [-1,1]) {
  oval(head, skin, sign*.097,.106,-.001,.020,.030,.022);
  oval(head, skinShadow, sign*.110,.108,.012,.006,.016,.009);
  oval(head, gold, sign*.112,.086,.018,.008,.009,.007);
}

oval(head, hair, 0,.182,-.027,.108,.087,.093);
oval(head, hair,0,.105,-.055,.098,.070,.067);
// Swept locks overlap the crown and flow back toward the braid.
for (const [x,y,z,w,height,d,angle] of [
  [-.062,.213,.036,.044,.030,.056,.47],[-.032,.229,.042,.046,.029,.049,.48],
  [.003,.236,.034,.042,.032,.049,.37],[.042,.228,.032,.038,.030,.056,-.45],
  [.073,.207,.029,.030,.028,.049,-.57],[-.047,.239,-.028,.051,.030,.063,.32],
  [.037,.238,-.027,.047,.031,.061,-.29],
]) {
  oval(head,hair,x,y,z,w,height,d).rotation.z = angle;
}

const braid = joint(head,"Braid",-.037,.114,-.089);
for (let i=0;i<6;i++) {
  const size = 1-i*.068;
  const y = -i*.036;
  const x = -.005-i*.004;
  oval(braid,hair,x-.012*size,y-.011,-.012-i*.002,.027*size,.031*size,.024*size).rotation.z = -.32;
  oval(braid,i % 2 ? hairHighlight : hair,x+.010*size,y-.023,-.015-i*.002,.022*size,.026*size,.025*size).rotation.z = .35;
}
oval(braid,gamcha[1],-.028,-.216,-.017,.023,.011,.024);
oval(braid,hair,-.028,-.237,-.016,.016,.024,.019);

for (let row=0; row<4; row++) {
  for (let i=0; i<32; i++) {
    const points = [];
    for (const [column, level] of [[i,row],[i+1,row],[i,row+1],[i+1,row+1]]) {
      const a = column / 32 * Math.PI * 2;
      const bulge = Math.sin(level / 4 * Math.PI) * .003;
      points.push(Math.cos(a)*(.115 + bulge), .151 + level*.012 + Math.cos(a)*.010,
        Math.sin(a)*(.112 + bulge)-.006);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute("uv",new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
    geometry.setIndex([0,2,1,2,3,1]);
    geometry.computeVertexNormals();
    part(head,gamcha[(i%2)+(row%2)*2],geometry);
  }
}
oval(head,gamcha[1],-.087,.147,-.081,.026,.023,.027);
for (let tail=0;tail<2;tail++) {
  for (let i=0;i<5;i++) {
    for (let col=0;col<2;col++) {
      const points = [[i,col],[i+1,col],[i,col+1],[i+1,col+1]].flatMap(([row,x]) => [
        -.092 - row*.008 - tail*.013 + (x-1)*(.020 - row*.0013),
        .153 - row*.019 + (x-1)*.004,
        -.086 - tail*.023 - row*.003 + (x-1)*.005,
      ]);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
      geometry.setAttribute("uv",new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
      geometry.setIndex([0,1,2,1,3,2]);
      geometry.computeVertexNormals();
      part(head,gamcha[col+(i%2)*2],geometry);
    }
  }
}

const upperLeg = .29, lowerLeg = .27;
const arms = [], legs = [];
for (const [i,side] of ["L","R"].entries()) {
  const sign = i ? 1 : -1;
  const thigh = joint(hips,"Thigh"+side,sign*.081,0,0);
  loft(thigh, salwar, [[-.315,.053,.050],[-.274,.069,.063],[-.164,.080,.074],[-.045,.078,.073],[.027,.055,.055]]);
  const shin = joint(thigh,"Shin"+side,0,-upperLeg,0);
  loft(shin,salwar,[[-.255,.042,.04],[-.232,.052,.049],[-.165,.062,.053],[-.071,.064,.058],[.031,.048,.039]]);
  loft(shin,trouserFold,[[-.250,.046,.043],[-.245,.051,.047],[-.227,.055,.052],[-.218,.054,.050]],20);
  const foot = joint(shin,"Foot"+side,0,-lowerLeg,0);
  oval(foot,skin,0,.020,.006,.039,.043,.043);
  oval(foot,sole,0,-.067,.035,.049,.012,.077);
  oval(foot,skin,0,-.044,.043,.045,.022,.069);
  line(foot,leather,[[-.041,-.046,.060],[-.029,-.023,.055],[0,-.016,.054],[.029,-.023,.055],[.041,-.046,.060]],.015);
  legs.push({thigh,shin,foot});

  const arm = joint(torso,"UpperArm"+side,sign*.154,.322,0);
  oval(arm,kurti,-sign*.018,.011,0,.055,.047,.050);
  loft(arm,kurti,[[-.144,.037,.040],[-.123,.043,.046],[-.064,.053,.053],[.008,.055,.054],[.034,.038,.039],[.049,.020,.022]],24);
  loft(arm,piping,[[-.151,.036,.039],[-.148,.042,.045],[-.132,.046,.050],[-.122,.042,.046]],20);
  loft(arm,skin,[[-.196,.028,.028],[-.171,.037,.034],[-.131,.035,.035]]);
  const elbow = joint(arm,"Forearm"+side,0,-.179,0);
  oval(elbow,skin,0,-.015,0,.034,.042,.030);
  loft(elbow,skin,[[-.166,.021,.021],[-.145,.027,.026],[-.053,.034,.030],[.029,.024,.023]]);
  const hand = joint(elbow,"Hand"+side,0,-.158,0);
  oval(hand,skin,0,-.025,.001,.027,.044,.023);
  oval(hand,skinLight,-sign*.019,-.024,.019,.014,.026,.015);
  if (side === "R") joint(hand,"MugGrip",-.034,-.055,.025);
  arms.push({arm,elbow,hand,sign});
}

await exportCook(rig, { torso, head, braid, apronFlap, arms, legs, upperLeg, lowerLeg }, new URL("../public/assets/models/mili.glb", import.meta.url));
console.log("Exported Mili with four animation clips and a mug grip.");
