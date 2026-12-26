import * as THREE from "three";
import { colorMaterial, exportRig, joint, line, locomotionClips, loft, oval, part } from "./cook-rig.mjs";

const skin = colorMaterial("Warm skin", 0xb07146);
const skinLight = colorMaterial("Skin highlights", 0xc58153);
const sandal = colorMaterial("Leather sandal", 0x794a30);
const sole = colorMaterial("Dark sole", 0x51392d);
const gold = colorMaterial("Gold jewelry", 0xd6a355, { metalness: .25 });
const hair = colorMaterial("Dark braid", 0x302427);
const darkHairLight = colorMaterial("Braid highlights", 0x49322c);
const grey = colorMaterial("Grey hair", 0x81776d);
const silver = colorMaterial("Grey hair highlights", 0xa69b8c);
const olive = colorMaterial("Olive kameez", 0x747446);
const oliveTrim = colorMaterial("Woven olive trim", 0xa49354);
const oliveTrousers = colorMaterial("Olive salwar", 0x595b37);
const scarf = colorMaterial("Indigo orna", 0x374e74, { side: THREE.DoubleSide });
const scarfTrim = colorMaterial("Woven orna trim", 0x7d819b);
const ochre = colorMaterial("GuestPanjabi", 0xb58036);
const ochreTrim = colorMaterial("GuestPanjabiTrim", 0xd39d55);
const ochreShadow = colorMaterial("GuestPanjabiShadow", 0x9a682e);
const plum = colorMaterial("Plum lungi lining", 0x694458);
const checks = colorMaterial("Checked lungi", 0xffffff, { vertexColors: true });
const checkColors = [0x70485e, 0x876174, 0x755069, 0xb08b92].map(hex => new THREE.Color(hex).toArray());

function checkedLungi(parent, sections) {
  const vertices = [], colors = [], normals = [];
  const columns = 32;
  const point = (row, col) => {
    const [y,width,depth] = sections[row];
    const angle = col / columns * Math.PI * 2;
    const fold = Math.cos(angle * 6)*.003 + Math.sin(angle * 3)*.002;
    return new THREE.Vector3(Math.cos(angle)*(width+fold),y,Math.sin(angle)*(depth+fold));
  };
  for (let row = 1; row < sections.length; row++) {
    for (let col = 0; col < columns; col++) {
      const color = checkColors[(row % 2) * 2 + (Math.floor(col/2) % 2)];
      for (const [r,c] of [[row-1,col],[row,col],[row-1,col+1],[row-1,col+1],[row,col],[row,col+1]]) {
        const around = point(r,c+1).sub(point(r,c-1));
        const up = point(Math.min(r+1,sections.length-1),c).sub(point(Math.max(0,r-1),c));
        vertices.push(...point(r,c).toArray());
        normals.push(...up.cross(around).normalize().toArray());
        colors.push(...color);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  part(parent,checks,geometry);
}

function guestRig(isWoman) {
  const shirt = isWoman ? olive : ochre;
  const cuff = isWoman ? oliveTrim : ochreTrim;
  const pants = isWoman ? oliveTrousers : plum;
  const rig = new THREE.Group();
  rig.name = isWoman ? "IndigoGuestRig" : "OchreGuestRig";
  const hips = joint(rig,"Hips",0,.644);
  const torso = joint(hips,"Torso");
  const head = joint(torso,"Head",0,isWoman ? .395 : .411);
  const width = isWoman ? .152 : .179;
  loft(torso,shirt,[[-.014,.121,.082],[.081,.118,.088],[.19,width*.87,.099],[.31,width,.085],[.350,width*.93,.079],
    [.376,width*.66,.064],[.395,.061,.052]],24);
  loft(hips,shirt,[[-.219,.151,.109],[-.191,.155,.115],[-.087,.139,.098],[.038,.124,.085]]);
  oval(torso,skin,0,.394,.006,.055,.063,.055);
  line(torso,cuff,[[-.063,.381,.052],[-.034,.334,.075],[.001,.327,.089],[.032,.336,.077],[.062,.382,.056]],.006);

  const headWidth = isWoman ? .104 : .113;
  loft(head,skin,[[.006,.030,.033,.024],[.019,.051,.045,.026],[.036,.071,.058,.025],
    [.063,headWidth*.84,.071,.021],[.095,headWidth*.96,.082,.016],[.133,headWidth,.089,.009],
    [.169,headWidth,.091,0],[.197,headWidth*.93,.085,-.007],
    [.222,headWidth*.77,.071,-.015],[.247,.018,.022,-.012]],32);
  for (const sign of [-1,1]) {
    oval(head,skin,sign*(headWidth-.006),.108,-.001,.023,.032,.021);
    if (isWoman) {
      oval(head,gold,sign*.114,.089,.012,.008,.012,.008);
      oval(head,gold,sign*.115,.073,.013,.007,.009,.007);
    }
  }
  const hairstyle = isWoman ? hair : grey;
  const highlight = isWoman ? darkHairLight : silver;
  oval(head,hairstyle,0,.185,-.031,headWidth+.007,.080,.091);
  oval(head,hairstyle,0,.119,-.060,headWidth*.90,.065,.064);
  for (const [i,[x,y,z,w,h,d]] of [
    [-.076,.210,.031,.036,.027,.048],[-.043,.232,.033,.042,.029,.052],
    [-.005,.239,.036,.041,.029,.049],[.034,.235,.022,.040,.029,.057],
    [.071,.215,.014,.034,.028,.049],[-.043,.240,-.032,.048,.027,.060],
    [.035,.237,-.035,.047,.026,.058],
  ].entries()) {
    oval(head,i===1 || i===4 ? highlight : hairstyle,x,y,z,w,h,d).rotation.z = isWoman ? .46 : -.31;
  }

  let braid, wrap;
  if (isWoman) {
    braid = joint(head,"Braid",-.039,.126,-.084);
    for (let i=0;i<6;i++) {
      const s = 1-i*.072;
      oval(braid,i%2 ? hair : darkHairLight,-.005-i*.006,-.033*i,-.011-i*.002,.029*s,.032*s,.027*s).rotation.z = (i%2 ? .40 : -.32);
    }
    oval(braid,scarf,-.036,-.196,-.023,.019,.008,.018);
    oval(braid,hair,-.039,-.219,-.023,.016,.023,.019);
    const scarfPath = new THREE.CatmullRomCurve3(
      [[-.096,.353,-.060],[-.114,.303,.048],[-.057,.251,.106],[.024,.249,.110],
        [.094,.306,.064],[.084,.364,-.040]].map(point => new THREE.Vector3(...point)));
    const scarfFront = new THREE.PlaneGeometry(1,1,24,6);
    const front = scarfFront.getAttribute("position");
    for (let i=0;i<front.count;i++) {
      const t = front.getX(i) + .5;
      const v = front.getY(i);
      const center = scarfPath.getPoint(t);
      const width = .057 + .017 * Math.sin(t*Math.PI);
      front.setXYZ(i,center.x,center.y + v*width,center.z + .009*(1-4*v*v) + .004*Math.sin(v*17));
    }
    scarfFront.computeVertexNormals();
    part(torso,scarf,scarfFront);
    line(torso,scarfTrim,scarfPath.getPoints(16).map(({x,y,z}) => [x,y-.030,z-.002]),.004);
    const drape = part(torso,scarf,new THREE.PlaneGeometry(.14,.46,3,8),-.098,.174,-.091);
    const fabric = drape.geometry.getAttribute("position");
    for (let i=0;i<fabric.count;i++) {
      const y = fabric.getY(i);
      const x = fabric.getX(i);
      fabric.setXYZ(i,x + .18*y, y, Math.cos(x*37)*.015 + y*.16);
    }
    drape.geometry.computeVertexNormals();
    line(torso,scarfTrim,[[-.194,-.049,-.127],[-.121,-.061,-.135],[-.056,-.049,-.127]],.0055);
    line(hips,oliveTrim,[[-.141,-.203,.052],[0,-.208,.116],[.141,-.203,.052]],.006);
  } else {
    oval(head,grey,-.080,.071,-.022,.028,.054,.054);
    oval(head,grey,.080,.071,-.022,.028,.054,.054);
    // The grey beard follows the jaw below the blank face.
    loft(head,grey,[[.002,.020,.025,.019],[.009,.039,.035,.027],[.018,.061,.042,.033],
      [.029,.073,.045,.037],[.042,.079,.042,.036],[.053,.071,.038,.031]],28);
    line(torso,ochreShadow,[[.001,.328,.103],[.001,.274,.104],[.001,.204,.104]],.006);
    for (const y of [.312,.273,.234]) oval(torso,ochreTrim,.011,y,.104,.006,.006,.005);
    wrap = joint(hips,"LungiDrape",0,-.124,0);
    checkedLungi(wrap,[[-.315,.145,.113],[-.280,.149,.12],[-.22,.152,.125],[-.155,.157,.125],
      [-.09,.156,.12],[-.027,.153,.113],[.02,.119,.09]]);
  }

  const upperLeg = .29, lowerLeg = .27;
  const arms=[], legs=[];
  for (const [i,side] of ["L","R"].entries()) {
    const sign = i ? 1 : -1;
    const thigh = joint(hips,"Thigh"+side,sign*.08,0,0);
    loft(thigh,pants,[[-.314,.047,.046],[-.277,.065,.063],[-.142,.078,.069],[-.035,.075,.069],[.026,.048,.043]]);
    const shin = joint(thigh,"Shin"+side,0,-upperLeg,0);
    oval(shin,pants,0,.007,0,.056,.051,.056);
    loft(shin,pants,[[-.239,.042,.040],[-.213,.05,.049],[-.131,.056,.052],[-.047,.058,.054],[.033,.042,.044]]);
    const foot = joint(shin,"Foot"+side,0,-lowerLeg,0);
    oval(foot,skin,0,.028,0,.041,.049,.037);
    oval(foot,sole,0,-.065,.035,.049,.014,.080);
    oval(foot,skin,0,-.043,.045,.045,.022,.072);
    line(foot,sandal,[[-.042,-.046,.060],[-.030,-.023,.055],[0,-.016,.054],
      [.030,-.023,.055],[.042,-.046,.060]],.016);
    legs.push({thigh,shin,foot});

    const arm = joint(torso,"UpperArm"+side,sign*(width-.005),.330,0);
    oval(arm,shirt,-sign*.020,.009,0,.059,.050,.051);
    loft(arm,shirt,[[-.146,.039,.039],[-.112,.048,.051],[-.051,.056,.052],
      [.008,.055,.049],[.035,.039,.039],[.051,.019,.021]],24);
    loft(arm,cuff,[[-.151,.039,.039],[-.147,.045,.045],[-.127,.049,.050],[-.118,.045,.046]],20);
    loft(arm,skin,[[-.196,.027,.029],[-.170,.034,.034],[-.14,.037,.034]]);
    const elbow=joint(arm,"Forearm"+side,0,-.18,0);
    oval(elbow,skin,0,-.009,0,.034,.039,.033);
    loft(elbow,skin,[[-.166,.023,.022],[-.136,.027,.024],[-.058,.034,.031],[.023,.025,.024]]);
    const hand=joint(elbow,"Hand"+side,0,-.159,0);
    oval(hand,skin,0,-.023,0,.030,.041,.025);
    oval(hand,skinLight,-sign*.018,-.024,.019,.016,.022,.014);
    if (side==="R") joint(hand,"GlassGrip",-.027,-.050,.021);
    arms.push({arm,elbow,hand,sign});
  }

  return {rig,hips,torso,head,braid,wrap,arms,legs,upperLeg,lowerLeg};
}

function seatedPose(joints, name) {
  const reach = name === "Reach";
  const sip = name === "Sip";
  const tracks = [new THREE.VectorKeyframeTrack("Hips.position",[0,1],[0,.507,0,0,.507,0])];
  function pose(joint,x,y=0,z=0) {
    if (!joint) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z)).toArray();
    tracks.push(new THREE.QuaternionKeyframeTrack(joint.name + ".quaternion",[0,1],[...q,...q]));
  }
  pose(joints.torso,reach ? .39 : sip ? .04 : .10, reach ? -.09 : 0);
  pose(joints.head,reach ? -.17 : sip ? -.14 : -.04);
  pose(joints.braid,reach ? -.13 : 0);
  if (joints.wrap) {
    pose(joints.wrap,-1.10);
    // Keep the wrap over the lap as the knees rise into the seated pose.
    tracks.push(
      new THREE.VectorKeyframeTrack("LungiDrape.position",[0,1],[0,-.062,.009,0,-.062,.009]),
      new THREE.VectorKeyframeTrack("LungiDrape.scale",[0,1],[1.15,1.15,1.08,1.15,1.15,1.08]),
    );
  }
  for(const {thigh,shin,foot} of joints.legs) {
    pose(thigh,-1.07);
    pose(shin,1.12);
    pose(foot,-.05);
  }
  for (const {arm,elbow,hand,sign} of joints.arms) {
    const serving = sign === 1;
    pose(arm, serving && sip ? -1.17 : serving && reach ? -1.13 : -.46, 0, serving && (sip || reach) ? -.46 : -sign*.08);
    pose(elbow, serving && sip ? -1.72 : serving && reach ? -.31 : -.60, 0, serving && (sip || reach) ? -.12 : 0);
    pose(hand, serving && sip ? -.09 : 0, serving ? .16 : 0, 0);
  }
  return new THREE.AnimationClip(name,1,tracks);
}

for (const [name,isWoman] of [["guest-indigo",true],["guest-ochre",false]]) {
  const joints = guestRig(isWoman);
  const clips = [...locomotionClips(joints), ...["Seated","Reach","Sip"].map(pose => seatedPose(joints,pose))];
  // Include the drape's upright orientation so seated and walking clips can blend.
  if (joints.wrap) {
    for (const clip of clips.slice(0,2)) {
      clip.tracks.push(
        new THREE.QuaternionKeyframeTrack("LungiDrape.quaternion",[0,1],[0,0,0,1,0,0,0,1]),
        new THREE.VectorKeyframeTrack("LungiDrape.position",[0,1],[0,-.124,0,0,-.124,0]),
        new THREE.VectorKeyframeTrack("LungiDrape.scale",[0,1],[1,1,1,1,1,1]),
      );
    }
  }
  await exportRig(joints.rig,clips,new URL("../public/assets/models/" + name + ".glb",import.meta.url));
  console.log("Exported " + name + " with five clips and a glass grip.");
}
