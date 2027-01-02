import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { colorMaterial, exportCook, loft, part } from "./cook-rig.mjs";

const skin = colorMaterial("Warm skin", 0xab714e);
const skinShadow = colorMaterial("Warm skin shadow", 0x9a6042);
const hair = colorMaterial("Dark brown hair", 0x2c211d);
const hairLight = colorMaterial("Warm curl highlights", 0x382820);
const kurta = colorMaterial("Teal kurta", 0x215254);
const cuff = colorMaterial("Rolled teal cuffs", 0x33706c);
const seam = colorMaterial("Kurta seams", 0x1e4646);
const trousers = colorMaterial("Charcoal trousers", 0x3d3d3f);
const trouserCuff = colorMaterial("Turned trouser cuff", 0x4b4745);
const sole = colorMaterial("Sandal soles", 0x443127);
const leather = colorMaterial("Sandal straps", 0x64412d);
const apron = colorMaterial("ApronFabric", 0xc28b2e, { side: THREE.DoubleSide });
const binding = colorMaterial("ApronBinding", 0xe1a444, { side: THREE.DoubleSide });
const pocket = colorMaterial("ApronPocket", 0xb27a24, { side: THREE.DoubleSide });
const gamcha = [0xaf342e, 0xd78a74, 0xdf937e, 0xffdfb6].map((color, i) => colorMaterial("Gamcha" + i, color, { side: THREE.DoubleSide }));


const field = (parent, material, width, height, sample, back=false) => {
  const points=[], uvs=[], indexes=[];
  for(let y=0;y<=height;y++) for(let x=0;x<=width;x++){
    points.push(...sample(x/width,y/height));
    uvs.push(x/width,y/height);
    const i=y*(width+1)+x;
    if(x&&y) indexes.push(...(back?[i-width-2,i-1,i-width-1,i-width-1,i-1,i]:[i-width-2,i-width-1,i-1,i-width-1,i,i-1]));
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uvs,2));
  mesh.setIndex(indexes);
  mesh.computeVertexNormals();
  return part(parent,material,mesh);
};
const spline = points => new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
function ribbon(parent, material, points, halfWidth, twist=0) {
  const curve=spline(points);
  return field(parent,material,4,18,(u,v)=>{
    const p=curve.getPoint(v), tangent=curve.getTangent(v);
    const across=new THREE.Vector3(tangent.y,-tangent.x,0).normalize();
    return p.addScaledVector(across,halfWidth*(u*2-1)*(0.91+.09*Math.sin(Math.PI*v)))
      .add(new THREE.Vector3(0,0,twist*(u*2-1)*Math.sin(v*3.14)+.002*(1-(u*2-1)**2))).toArray();
  });
}
function drape(parent, material, rows, wrinkles) {
  const profile=spline(rows.map(([y,width,z])=>[width,y,z]));
  return field(parent,material,14,17,(u,v)=>{
    const p=profile.getPoint(v), x=2*u-1;
    return [p.x*x, p.y+wrinkles*.26*Math.sin(x*6+v)*Math.sin(v*Math.PI),p.z-.026*x*x+
      wrinkles*(Math.sin(x*9+v*2.4)*.50+Math.cos(x*16-v*3)*.24)*Math.sin(v*Math.PI)];
  });
}
function thread(parent, material, points, count, radius) {
  const curve=spline(points);
  for(let i=0;i<count;i++) line(parent,material,[curve.getPoint(i/count).toArray(),curve.getPoint((i+.5)/count).toArray()],radius);
}
const rich = (name,color,roughness=.78) => colorMaterial(name,color,{roughness,side:THREE.DoubleSide});
const gamchaFabric=rich("Gamcha woven check",0xffffff,.83);
gamchaFabric.vertexColors = true;
const hairGroove=rich("Hair comb grooves",0x29201a,.62);
const apronThread=rich("ApronThread",0xffcb66);
const inkSeam=rich("Indigo topstitch",0x375e58);
const copper=rich("Dull brass",0xa46932,.49);
copper.metalness = .42;
const seamTan=rich("Sandal topstitch",0xa88762);


function joint(parent, name, x = 0, y = 0, z = 0) {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function oval(parent, material, x, y, z, width, height, depth) {
  const segments = Math.max(width, height, depth) > .025 ? 12 : 8;
  return part(parent, material, new THREE.SphereGeometry(1, segments, segments * .75).scale(width, height, depth), x, y, z);
}

function line(parent, material, points, radius) {
  return part(parent, material, new THREE.TubeGeometry(spline(points), Math.max(1, points.length - 1), radius, 5, false));
}

// Each cross section follows one or two of the existing gameplay joints.
// The same surface continues through the elbows and knees in every carry pose.
function skinnedTube(root, origin, material, sections, bones, name) {
  const crossSection = loft(origin, material, sections.map(row => row.slice(0, 4)), 16);
  const { geometry } = crossSection;
  crossSection.removeFromParent();
  const indices = [], weights = [];
  for (const [, , , , first, second, blend] of sections) {
    for (let i = 0; i <= 16; i++) {
      indices.push(first, second, 0, 0);
      weights.push(1 - blend, blend, 0, 0);
    }
  }
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  root.updateMatrixWorld(true);
  geometry.translate(...origin.getWorldPosition(new THREE.Vector3()).toArray());
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = name;
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
}

const checkColors = [0x913023, 0xb66b53, 0xb8735b, 0xeedcba].map(color => new THREE.Color(color));

function checked(mesh, columns, rows, cellX = 1, cellY = 1) {
  const surface = mesh.geometry.toNonIndexed();
  const uv = surface.getAttribute("uv");
  const colors = [];
  for (let i = 0; i < uv.count; i += 3) {
    const u = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3;
    const v = (uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3;
    const x = Math.floor(u * columns / cellX), y = Math.floor(v * rows / cellY);
    const color = checkColors[(x % 2) + 2 * (y % 2)];
    for (let j = 0; j < 3; j++) {
      const shade = .96 + Math.sin(uv.getX(i + j) * 93) * .038 + Math.sin(uv.getY(i + j) * 65) * .036;
      colors.push(...color.toArray().map(channel => Math.round(channel * shade * 255)));
    }
  }
  // Keep an index so pieces can share the same material batch at export.
  surface.setIndex(Array.from({ length: uv.count }, (_, i) => i));
  surface.setAttribute("color", new THREE.Uint8BufferAttribute(colors, 3, true));
  mesh.geometry = mergeVertices(surface);
}

const rig = new THREE.Group();
rig.name = "RatanRig";
const hips = joint(rig, "Hips", 0, 0.644);
const torso = joint(hips, "Torso");
loft(torso, kurta, [[-.032,.132,.086], [.012,.139,.094], [.11,.145,.087], [.25,.158,.097], [.33,.176,.088], [.365,.159,.080], [.395,.114,.064], [.415,.067,.051]], 24);

field(hips,kurta,36,16,(u,v)=>{
  const a=u*Math.PI*2, x=Math.cos(a);
  const slit=THREE.MathUtils.smoothstep(Math.abs(x),.57,.88);
  const hem=-.139+.125*slit;
  const y=THREE.MathUtils.lerp(hem,.019,v);
  return [x*(.163-.018*v),y,Math.sin(a)*(.142-.046*v)];
},true);


line(torso, seam, [[0,.389,.075],[0,.29,.101],[0,.16,.095]], .008);
for (const y of [.374,.351]) oval(torso, cuff, .005,y,.103,.006,.006,.004);
loft(torso, cuff, [[.352,.063,.05], [.399,.077,.055], [.429,.065,.055], [.434,.053,.05]]);

oval(torso, skin, 0,.430,-.002,.055,.076,.057);
for(const s of [-1,1]) {
  const collar = [[s*.017,.414,.056],[s*.060,.432,.030],[s*.079,.428,-.012]];
  ribbon(torso,cuff,collar,.017,.009);
  line(torso,seam,[[s*.006,.366,.085],[s*.039,.385,.080],[s*.060,.417,.055]],.0022);
}
for(const y of [.36,.326]) {
  oval(torso, seam, .007,y,.094,.007,.007,.0025);
  oval(torso, cuff, .007,y,.096,.0054,.0054,.002);
}
thread(torso, inkSeam, [[-.133,.010,-.049],[-.090,.045,-.076],[0,.063,-.094],[.090,.045,-.076],[.133,.010,-.049]],19,.0007);



const bib = [[.077,.129,.113],[.157,.116,.126],[.234,.101,.131],[.292,.096,.127]];
drape(torso, apron, bib,.0055);
const bibEdge=[[-.096,.292,.101],[-.047,.292,.120],[0,.292,.127],[.047,.292,.120],[.096,.292,.101]];
line(torso,binding,bibEdge,.0031);
thread(torso,apronThread,bibEdge.map(([x,y,z])=>[x*.96,y-.007,z+.002]),14,.0009);
for(const s of [-1,1]){
  ribbon(torso,binding,[[s*.082,.268,.123],[s*.092,.322,.088],[s*.084,.391,.053],[s*.066,.427,-.006],[s*.080,.382,-.069],[s*.128,.092,-.073]],.009,.004);
  oval(torso,copper,s*.083,.279,.122,.0073,.0073,.0031);
}
const apronFlap=joint(hips,"ApronFlap",0,.083,.103);
drape(apronFlap,apron,[[-.248,.145,.069],[-.232,.154,.062],[-.183,.151,.048],[-.128,.143,.039],[-.060,.134,.028],[.008,.129,.016]],.008);
const hem=[[-.145,-.246,.100],[-.127,-.250,.106],[-.062,-.251,.121],[0,-.251,.128],[.062,-.251,.121],[.127,-.250,.106],[.145,-.246,.100]];
line(apronFlap,binding,hem.map(([x,y,z])=>[x,y,z-.058]),.003);
thread(apronFlap,apronThread,hem.map(([x,y,z])=>[x*.98,y+.008,z-.054]),25,.0009);
drape(apronFlap,pocket,[[-.162,.058,.057],[-.153,.073,.058],[-.127,.081,.057],[-.088,.082,.053],[-.080,.082,.050]],.003);
const pocketTop=[[-.082,-.079,.056],[-.043,-.081,.075],[0,-.080,.079],[.043,-.081,.075],[.082,-.079,.056]];
const pocketEdge=[[-.079,-.088,.061],[-.077,-.139,.083],[-.061,-.157,.091],[0,-.165,.105],[.061,-.157,.091],[.077,-.139,.083],[.079,-.088,.061]];
line(apronFlap,binding,pocketTop.map(([x,y,z])=>[x,y,z-.026]),.0025);
thread(apronFlap,apronThread,pocketEdge.map(([x,y,z])=>[x,y,z-(.025+(-y-.080)*.27)]),24,.0009);
loft(hips, binding, [[.071,.142,.105],[.093,.144,.108]],24);
line(hips,binding,[[-.129,.085,.089],[-.072,.087,.111],[0,.088,.130],[.072,.087,.112],[.129,.085,.090]],.004);
oval(hips, apron, 0,.079,-.119,.026,.018,.018);
for(const s of [-1,1]){
  ribbon(hips,binding,[[s*.004,.083,-.121],[s*.054,.109,-.134],[s*.083,.077,-.136],[s*.051,.069,-.136],[s*.013,.077,-.126]],.010,.005);
  ribbon(hips,apron,[[s*.008,.080,-.127],[s*.038,.032,-.138],[s*.041,-.013,-.128],[s*.057,s>0?-.111:-.082,-.123]],.011,.005);
}
const head = joint(torso, "Head",0,.447);
loft(head, skin, [[.004,.029,.033,.014],[.014,.061,.051,.018],[.034,.081,.069,.016],[.060,.100,.081,.013],[.092,.109,.087,.009],[.129,.115,.090,.005],[.168,.113,.092,0],[.202,.104,.089,-.004],[.231,.083,.073,-.009],[.253,.019,.022,-.013]], 40);
for (const sign of [-1, 1]) {
  oval(head, skin, sign*.113,.115,-.002,.023,.038,.023);
  oval(head, skinShadow, sign*.130,.116,.006,.005,.014,.010);
}


oval(head,hair,0,.196,-.015,.119,.080,.110);
oval(head,hair,0,.133,-.062,.103,.082,.065);
// Directional, tapered locks share the cap so the silhouette reads as a curl pattern.
for(const [i,[x,y,z,w,h,d,a]] of [
  [-.093,.213,.037,.030,.036,.053,.37],[-.064,.232,.050,.032,.042,.052,.31],[-.033,.250,.048,.035,.041,.057,.38],
  [.003,.252,.046,.036,.049,.054,.37],[.037,.242,.044,.031,.046,.054,.43],[.069,.228,.036,.035,.042,.056,.48],[.095,.207,.016,.026,.040,.055,.48],
  [-.088,.218,-.022,.035,.045,.052,.37],[-.050,.243,-.028,.038,.051,.056,.29],[-.011,.244,-.034,.041,.053,.060,.30],
  [.036,.239,-.053,.035,.049,.059,.42],[.077,.221,-.048,.041,.045,.049,.44],[-.054,.199,-.082,.048,.048,.042,.29],
  [.005,.216,-.088,.048,.048,.051,.28],[.060,.201,-.084,.037,.046,.044,.38],
].entries()){
  const lock=oval(head,i%5===0?hairLight:hair,x,y,z,w,h,d);
  lock.rotation.z=a; lock.rotation.x=-.46; if(z>.015){lock.position.y-=.011; lock.position.z+=.004;}
  lock.updateMatrix();
  for(const stripe of [-.23,.26]){
    const coords=[];
    for(let step=0;step<=6;step++){
      const t=step/6, angle=t*1.9-.36;
      const turn=stripe+.17*Math.sin(t*3.1);
      coords.push(new THREE.Vector3((w+.0006)*Math.sin(turn)*Math.cos(angle),
        (h+.0006)*Math.sin(angle),(d+.0006)*Math.cos(turn)*Math.cos(angle)).applyMatrix4(lock.matrix).toArray());
    }
    line(head,hairGroove,coords,.0005);
  }
}
for(const s of [-1,1]) oval(head,hair,s*.107,.135,-.037,.016,.030,.045);
checked(field(head,gamchaFabric,56,10,(u,v)=>{
  const a=2*Math.PI*u, fold=Math.sin(a*3+.65)*.002+Math.sin(a*5-v*6)*.0014;
  const across = Math.sin(v*Math.PI);
  return [Math.cos(a)*(.123+across*.005+fold),.150+.051*v+Math.cos(a)*.005+Math.sin(a*2)*.003,
    Math.sin(a)*(.112+.005*across+fold)-.008];
}), 56, 10, 2, 2);
for(const v of [0.035,.965]){
  const edge=[];
  for(let j=0;j<=40;j++){
    const a=2*Math.PI*j/40, fold=Math.sin(a*3+.65)*.002+Math.sin(a*5-v*6)*.0014;
    edge.push([Math.cos(a)*(.1245+Math.sin(v*Math.PI)*.005+fold),.150+.051*v+Math.cos(a)*.005+Math.sin(a*2)*.003,
      Math.sin(a)*(.114+.005*Math.sin(v*Math.PI)+fold)-.008]);
  }
  line(head,gamcha[0],edge,.0018);
}
const knot = oval(head,gamcha[0],-.105,.164,-.098,.031,.023,.028);
knot.rotation.set(.16,.42,.53);
for(const s of [-1,1]){
  checked(field(head,gamchaFabric,12,12,(u,v)=>{
    const edge=2*u-1, w=.019*(1-.21*v), sag=v*(s===1?.113:.088);
    return [-.103+s*.012+s*v*.023-v*.021 + edge*w,.165-sag+.003*edge*Math.sin(v*2.6),
      -.108-v*.019-s*.009+Math.sin(v*4+edge*4.1)*.006+edge*.009];
  }),12,12,3,2);
  for(let i=0;i<9;i++){
    const f=i/8;
    const end=[-.103+s*.012+s*.023-.021+(f*2-1)*.015,.165-(s===1?.113:.088)+.003*(f*2-1)*Math.sin(2.6),-.127-s*.009+Math.sin(4+(f*2-1)*4.1)*.006+(f*2-1)*.009];
    line(head, i%4===0?gamcha[3]:gamcha[0],[end,[end[0]+Math.sin(i)*.0018,end[1]-.0045-(i%3)*.0013,end[2]-.0014]],.0007);
  }
}
const upperLeg = .29, lowerLeg = .27;
const arms = [], legs = [];
for (const [i, side] of ["L", "R"].entries()) {
  const sign = i ? 1 : -1;
  const thigh = joint(hips, "Thigh"+side, sign*.087,0,0);
  const shin = joint(thigh, "Shin"+side,0,-upperLeg,0);
  skinnedTube(rig, thigh, trousers, [
    [-.556,.043,.041,0,1,1,0],[-.535,.049,.049,0,1,1,0],
    [-.472,.052,.052,0,1,1,0],[-.402,.056,.053,0,1,1,0],
    [-.343,.056,.055,0,0,1,.97],[-.314,.057,.055,0,0,1,.78],
    [-.290,.059,.056,.004,0,1,.5],[-.263,.061,.057,.004,0,1,.18],
    [-.228,.065,.060,0,0,1,0],[-.154,.075,.069,0,0,1,0],
    [-.084,.079,.075,0,0,1,0],[-.024,.082,.076,0,0,1,0],[.03,.058,.048,0,0,1,0],
  ], [thigh, shin], "Ratan trouser "+side);
  loft(shin, trouserCuff, [[-.258,.047,.046],[-.253,.053,.051],[-.229,.055,.054],[-.223,.052,.052]], 20);
  const foot = joint(shin, "Foot"+side,0,-lowerLeg,0);

  loft(foot,skin,[[-.067,.017,.026,.037],[-.058,.036,.045,.020],[-.042,.043,.040,.006],[-.023,.038,.034,-.001],[.010,.035,.032,-.002],[.042,.033,.030,-.004]],20);
  // Beveled soles taper toward the heel and keep a flat contact patch.
  const shoeSections=[[-.081,.001,.001,.044],[-.080,.044,.077,.039],[-.075,.052,.087,.040],[-.064,.054,.091,.041],[-.056,.049,.087,.041],[-.055,.001,.001,.044]];
  loft(foot,sole,shoeSections,24);
  oval(foot,skin,0,-.043,.046,.048,.026,.077);
  const shoePath=[[-.046,-.053,.070],[-.035,-.032,.056],[0,-.019,.049],[.036,-.032,.056],[.046,-.053,.070]];
  ribbon(foot,leather,shoePath,.013,.004);
  thread(foot,seamTan,[[-.043,-.052,.076],[-.032,-.032,.065],[0,-.018,.057],[.032,-.032,.065],[.043,-.052,.076]],17,.0008);
  for(let i=0;i<4;i++){
    const x=sign*(-.027+.014*i), z=.116-.003*i;
    const toe=oval(foot,skin,x,-.043,z,.012-.001*i,.014,.010);
    toe.rotation.y=-sign*.21;
  }
  legs.push({thigh, shin, foot});

  const arm = joint(torso, "UpperArm"+side,sign*.173,.344,0);

  const elbow = joint(arm, "Forearm"+side,0,-.182,0);
  const hand = joint(elbow, "Hand"+side,0,-.166,0);
  skinnedTube(rig, arm, kurta, [
    [-.144,.038,.039,0,0,1,1],[-.117,.047,.048,0,0,1,1],
    [-.080,.049,.049,0,0,1,.97],[-.036,.051,.051,0,0,1,.88],
    [-.005,.053,.052,-.002,0,1,.74],[.018,.045,.046,-.004,0,1,.46],
    [.030,.032,.035,-.006,0,1,.28],[.041,.003,.004,-.007,0,1,.12],
  ],[torso, arm],"Ratan sleeve "+side);
  loft(arm,cuff,[[-.150,.038,.039],[-.145,.048,.050],[-.124,.051,.051],[-.112,.048,.050]],16);
  skinnedTube(rig, arm, skin, [
    [-.375,.018,.015,0,1,2,1],[-.353,.019,.016,0,1,2,.64],[-.336,.020,.019,0,1,2,.21],
    [-.312,.025,.023,0,1,2,0],[-.264,.030,.029,0,1,2,0],[-.225,.033,.031,0,0,1,.96],
    [-.200,.032,.031,0,0,1,.78],[-.182,.032,.032,0,0,1,.52],[-.165,.034,.034,0,0,1,.26],
    [-.145,.035,.035,0,0,1,.05],[-.130,.037,.036,0,0,1,0],
  ],[arm, elbow, hand],"Ratan arm "+side);
  oval(hand,skin,0,-.025,0,.024,.030,.017);
  for(let finger=0;finger<4;finger++){
    const x=sign*(-.018+finger*.011), length=[.041,.049,.047,.039][finger];
    line(hand,skin,[[x,-.029,-.004],[x+sign*.001,-.030-length*.62,.001],[x-sign*.001,-.029-length,.011]],.0068-finger*.0005);
    oval(hand,skin,x-sign*.001,-.029-length,.011,.0068-finger*.0005,.0062,.0065-finger*.0004);
  }
  line(hand,skin,[[-sign*.016,-.013,.006],[-sign*.029,-.032,.011],[-sign*.028,-.047,.020]],.0092);
  oval(hand,skin,-sign*.028,-.047,.020,.009,.008,.008);
  if (side === "R") joint(hand, "MugGrip", -.032,-.059,.027);
  arms.push({ arm, elbow, hand, sign });
}

await exportCook(rig, { torso, head, apronFlap, arms, legs, upperLeg, lowerLeg }, new URL("../public/assets/models/ratan.glb", import.meta.url));
console.log("Exported game-ready Ratan with the existing clips, continuous joint meshes and mug grip.");
