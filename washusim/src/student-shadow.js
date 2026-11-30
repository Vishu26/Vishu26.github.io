import * as T from "../vendor/three.module.min.js";

// Project the articulated figure onto each receiving surface. This also works on
// individual stair treads without refreshing the campus-wide shadow map every frame.
const joints = ["Pelvis","Spine2","Head","LUpperArm","LForearm","LHand",
  "RUpperArm","RForearm","RHand","LThigh","LCalf","LFoot","LToe0","RThigh","RCalf","RFoot","RToe0"];
const segments = [[0,1,.184],[1,2,.102],[2,2,.115],
  [3,4,.068],[4,5,.055],[6,7,.068],[7,8,.055],
  [9,10,.106],[10,11,.071],[11,12,.064],[13,14,.106],[14,15,.071],[15,16,.064]];

export function studentShadow(materials, sources) {
  const rigs = Object.fromEntries(Object.entries(sources).map(([key,{scene}]) =>
    [key,joints.map(name=>scene.getObjectByName("Rig"+name))]));
  const uniforms = {
    studentJoints: {value: joints.map(()=>new T.Vector3())},
    shadowOrigin: {value:new T.Vector3()},
    castingSun: {value:new T.Vector3(0,1,0)},
    castStrength: {value:0},
    contactEnabled: {value:0},
  };
  const field = `
    varying vec3 receiver;
    uniform vec3 studentJoints[${joints.length}],shadowOrigin,castingSun;
    uniform float castStrength,contactEnabled;
    float limbShadow(vec3 a,vec3 b,float radius) {
      vec3 eye=receiver-a, limb=b-a;
      vec3 p=eye-castingSun*dot(eye,castingSun);
      vec3 ab=limb-castingSun*dot(limb,castingSun);
      float t=clamp(dot(p,ab)/max(dot(ab,ab),.00001),0.,1.);
      float depth=dot(limb*t-eye,castingSun);
      float blur=.035+max(0.,depth)*.040;
      return (1.-smoothstep(max(0.,radius-blur),radius+blur,length(p-ab*t)))*smoothstep(-radius,.03,depth);
    }
    float soleContact(vec3 heel,vec3 toe) {
      vec2 segment=toe.xz-heel.xz, delta=receiver.xz-heel.xz;
      float t=clamp(dot(segment,delta)/max(dot(segment,segment),.00001),0.,1.);
      float h=max(0.,mix(heel.y-.085,toe.y-.035,t)-receiver.y);
      vec2 d=delta-t*segment;
      return exp(-dot(d,d)/(.012+.06*h))/(1.+11.*h);
    }\n`;
  for (const name of ["terrain","granite","atriumTile","tiledJoint","threshold","floor","curb"]) {
    const material=materials[name], previous=material.onBeforeCompile;
    const key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+"-student-shadow";
    material.onBeforeCompile = shader => {
      previous(shader);
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader = "varying vec3 receiver;\n"+shader.vertexShader.replace(
        "#include <project_vertex>","#include <project_vertex>\n receiver=(modelMatrix*vec4(transformed,1.)).xyz;");
      shader.fragmentShader = field+shader.fragmentShader.replace(
        "#include <opaque_fragment>",`if(contactEnabled>.5 && distance(receiver,shadowOrigin)<8.) {
          float coverage=0.;
          if(castStrength>.001) {
            ${segments.map(([a,b,r])=>`coverage=max(coverage,limbShadow(studentJoints[${a}],studentJoints[${b}],${r}));`).join("\n")}
          }
          float contact=max(soleContact(studentJoints[11],studentJoints[12]),soleContact(studentJoints[15],studentJoints[16]));
          outgoingLight-=coverage*castStrength*(reflectedLight.directDiffuse+reflectedLight.directSpecular);
          outgoingLight*=1.-.25*contact;
        }\n#include <opaque_fragment>`);
    };
  }
  let strength=0;
  return {
    sun(solar, cloud) {
      const direction=uniforms.castingSun.value.fromArray(solar.direction);
      strength=.84*T.MathUtils.smoothstep(direction.y,.09,.25)*(1-.88*cloud);
      direction.y=Math.max(.29,direction.y);
      direction.normalize();
    },
    update(name, position, visible, outdoors) {
      uniforms.contactEnabled.value=visible ? 1 : 0;
      if(!visible)return;
      uniforms.castStrength.value=outdoors ? strength : 0;
      uniforms.shadowOrigin.value.copy(position);
      rigs[name].forEach((bone,i)=>bone.getWorldPosition(uniforms.studentJoints.value[i]));
    },
  };
}
