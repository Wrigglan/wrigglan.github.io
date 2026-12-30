import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { EffectComposer } from "./vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/postprocessing/RenderPass.js";
import { SSAOPass } from "./vendor/postprocessing/SSAOPass.js";
import { OutputPass } from "./vendor/postprocessing/OutputPass.js";
import { ShaderPass } from "./vendor/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "./vendor/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "./vendor/postprocessing/BokehPass.js";
import { RGBELoader } from "./vendor/loaders/RGBELoader.js";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { KTX2Loader } from "./vendor/loaders/KTX2Loader.js";

const DOOR_OPEN = -1.88;

const FILM_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
  },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 fromC = uv - 0.5;
      float ca = 0.0011;
      float r = texture2D(tDiffuse, uv + fromC * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - fromC * ca).b;
      vec3 col = vec3(r, g, b);
      float vig = smoothstep(0.92, 0.32, length(fromC * vec2(1.05, 1.0)));
      col *= mix(0.74, 1.0, vig);
      float grain = hash(uv * vec2(1280.0, 720.0) + time) - 0.5;
      col += grain * 0.035;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const FOCUS = {
  room: { pos: [1.15, 1.72, 2.15], target: [-1.55, 1.15, -0.85] },
  desk: { pos: [-0.92, 1.48, 1.12], target: [-2.08, 0.84, 0.08] },
  map: { pos: [0.38, 1.52, -0.18], target: [0.46, 0.9, -1.58] },
  locker: { pos: [1.55, 1.55, 1.35], target: [3.05, 1.05, 0.15] },
  lockerOpen: { pos: [1.85, 1.48, 0.15], target: [2.62, 1.52, 0.42] },
  doorInner: { pos: [2.05, 1.38, -0.05], target: [2.55, 1.22, -0.42] },
  doorLower: { pos: [2.08, 0.78, -0.02], target: [2.52, 0.52, -0.4] },
  doorSide: { pos: [2.35, 1.32, 0.95], target: [2.7, 1.2, 0.48] },
  doorPhoto: { pos: [1.95, 1.48, 0.72], target: [2.58, 1.42, 0.46] },
  plagg: { pos: [1.95, 1.38, 0.08], target: [3.02, 1.12, 0.0] },
  jacka: { pos: [-1.72, 1.08, -0.02], target: [-2.5, 0.68, -0.18] },
  tidning: { pos: [-2.42, 1.28, 0.62], target: [-2.42, 0.82, 0.34] },
  order: { pos: [-2.42, 1.02, 0.95], target: [-2.5, 0.84, 0.44] },
  bed: { pos: [-1.2, 1.48, 0.72], target: [-2.95, 0.95, -1.05] },
};

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl") || c.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}

export function deviceIsWeak() {
  const mem = navigator.deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  if (navigator.connection && navigator.connection.saveData) return true;
  if (typeof mem === "number" && mem <= 2) return true;
  if (cores <= 2) return true;
  return false;
}

export class BarracksScene {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.clickables = [];
    this.pins = [];
    this.lockerOpen = false;
    this.doorOpenAngle = DOOR_OPEN;
    this.clock = new THREE.Clock();
    this.anim = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.down = null;
    this.mobile = matchMedia("(pointer: coarse)").matches;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.mobile,
      powerPreference: "low-power",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.mobile ? THREE.PCFSoftShadowMap : THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10151c);
    this.scene.fog = new THREE.Fog(0x10151c, 9, 18);

    this.camera = new THREE.PerspectiveCamera(this.mobile ? 64 : 52, window.innerWidth / window.innerHeight, 0.08, 40);
    this.camera.position.set(...FOCUS.room.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(...FOCUS.room.target);
    this.controls.enabled = false;
    this.yaw = 0;
    this.pitch = 0;
    this.keys = new Set();
    this.moveAxis = { x: 0, y: 0 };
    this.lookDrag = null;
    this.eye = 1.65;
    this.lookAtPoint(FOCUS.room.target);
    this.build();
    this.bind();
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  build() {
    this.scene.add(new THREE.AmbientLight(0xffe6cc, this.mobile ? 0.38 : 0.22));
    this.scene.add(new THREE.HemisphereLight(0xc5d4e4, 0x6a5844, this.mobile ? 0.62 : 0.38));

    const bounce = new THREE.PointLight(0xffd7b0, 0.7, 8, 1.4);
    bounce.position.set(-0.2, 1.7, 0.4);
    this.scene.add(bounce);

    const fluoro = new THREE.PointLight(0xe4eef6, 0.95, 8, 1.35);
    fluoro.position.set(-0.1, 2.32, 0.05);
    fluoro.castShadow = !this.mobile;
    fluoro.shadow.mapSize.set(512, 512);
    fluoro.shadow.bias = -0.0015;
    fluoro.shadow.radius = 6;
    this.scene.add(fluoro);

    this.lamp = new THREE.SpotLight(0xffb56a, 6.2, 4.8, 0.62, 0.72, 1.15);
    this.lamp.position.set(-2.54, 1.22, -0.22);
    this.lamp.target.position.set(-2.02, 0.78, 0.1);
    this.lamp.castShadow = true;
    const shadowSize = this.mobile ? 512 : 1024;
    this.lamp.shadow.mapSize.set(shadowSize, shadowSize);
    this.lamp.shadow.camera.near = 0.15;
    this.lamp.shadow.camera.far = 5;
    this.lamp.shadow.bias = -0.0006;
    this.lamp.shadow.radius = 8;
    this.scene.add(this.lamp, this.lamp.target);

    const bulb = new THREE.PointLight(0xffc890, 1.8, 3.1, 1.25);
    bulb.position.set(-2.48, 1.12, -0.22);
    this.scene.add(bulb);

    const evening = new THREE.DirectionalLight(0x8eafd4, 0.85);
    evening.position.set(0.55, 1.9, -4.4);
    evening.castShadow = true;
    evening.shadow.mapSize.set(this.mobile ? 512 : 1024, this.mobile ? 512 : 1024);
    evening.shadow.camera.near = 0.5;
    evening.shadow.camera.far = 12;
    evening.shadow.camera.left = -3.2;
    evening.shadow.camera.right = 3.2;
    evening.shadow.camera.top = 3;
    evening.shadow.camera.bottom = -1.2;
    evening.shadow.bias = -0.0004;
    evening.shadow.radius = 6;
    this.scene.add(evening);

    const bedFill = new THREE.PointLight(0xffe2c4, 0.85, 4.2, 1.3);
    bedFill.position.set(-2.3, 1.55, -0.7);
    this.scene.add(bedFill);

    const wash = new THREE.SpotLight(0x9eb6d4, 2.6, 5.2, 0.78, 0.85, 1.1);
    wash.position.set(0.55, 1.85, -2.35);
    wash.target.position.set(0.42, 0.8, -1.35);
    this.scene.add(wash, wash.target);

    this.radioGlow = new THREE.PointLight(0xffd27a, 0.35, 0.8, 1.8);
    this.radioGlow.position.set(-1.58, 0.86, 0.46);
    this.scene.add(this.radioGlow);

    this.initMaterials();
    this.addRoom();
    this.addWindowWorld();
    this.addDesk();
    this.addChair();
    this.loadFurniture();
    this.addMapTable();
    this.addLocker();
    this.addBed();
    this.addWallDetails();
    this.addArchitecture();
    this.addClutter();
    this.loadPbr();
    this.setupComposer();
  }

  addRoom() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.4),
      this.floorMat
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.userData.lightmap = "golv";
    this.scene.add(floor);

    const wallMat = this.wallMat;
    const woodMat = this.woodMat;
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.4),
      new THREE.MeshStandardMaterial({ color: 0xddd6c6, roughness: 0.92 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 2.58;
    ceil.userData.lightmap = "tak";
    this.scene.add(ceil);

    const backBits = [
      [3.15, 2.58, -2.025, 1.29],
      [2.15, 2.58, 2.525, 1.29],
      [1.9, 0.78, 0.55, 0.39],
      [1.9, 0.38, 0.55, 2.39],
    ];
    for (const [w, h, x, y] of backBits) {
      const piece = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
      piece.position.set(x, y, -2.7);
      piece.receiveShadow = true;
      piece.userData.lightmap = "bak";
      this.scene.add(piece);
    }

    for (const [geo, x, ry] of [
      [new THREE.PlaneGeometry(5.4, 2.58), -3.6, Math.PI / 2],
      [new THREE.PlaneGeometry(5.4, 2.58), 3.6, -Math.PI / 2],
      [new THREE.PlaneGeometry(7.2, 2.58), 0, Math.PI],
    ]) {
      const wall = new THREE.Mesh(geo, wallMat);
      wall.position.set(x, 1.29, x === 0 ? 2.7 : 0);
      wall.rotation.y = ry;
      wall.receiveShadow = true;
      if (x === 0) wall.userData.lightmap = "fram";
      this.scene.add(wall);
    }

    const housing = roundedMesh(1.42, 0.08, 0.24, 0.012, new THREE.MeshStandardMaterial({ color: 0xc8c4b8, roughness: 0.42, metalness: 0.28 }));
    housing.position.set(-0.1, 2.5, 0.05);
    this.scene.add(housing);
    const diffuser = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.02, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xf4f1e4, emissive: 0xe7eef4, emissiveIntensity: 0.85, roughness: 0.35 })
    );
    diffuser.position.set(-0.1, 2.45, 0.05);
    this.scene.add(diffuser);
    for (const z of [-0.04, 0.04]) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 1.18, 10),
        new THREE.MeshBasicMaterial({ color: 0xf7f4e6 })
      );
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.1, 2.455, 0.05 + z);
      this.scene.add(tube);
    }
  }

  addWindowWorld() {
    const frameMat = new THREE.MeshLambertMaterial({ color: 0xe7e1d4 });
    const bars = [
      [2.02, 0.06, 0.08, 0.55, 2.16, -2.64],
      [2.02, 0.07, 0.1, 0.55, 0.8, -2.62],
      [0.06, 1.42, 0.08, -0.4, 1.48, -2.64],
      [0.06, 1.42, 0.08, 1.5, 1.48, -2.64],
      [0.045, 1.28, 0.05, 0.55, 1.48, -2.63],
      [1.78, 0.045, 0.05, 0.55, 1.48, -2.63],
    ];
    for (const [w, h, d, x, y, z] of bars) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
      bar.position.set(x, y, z);
      bar.castShadow = true;
      this.scene.add(bar);
    }

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.78, 1.28),
      new THREE.MeshBasicMaterial({
        map: frostTexture(),
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    glass.position.set(0.55, 1.48, -2.61);
    this.scene.add(glass);

    const curtainMat = new THREE.MeshStandardMaterial({
      map: curtainTexture(),
      color: 0xd8ccb0,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    for (const x of [-0.52, 1.62]) {
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.42, 4, 1), curtainMat);
      curtain.position.set(x, 1.46, -2.52);
      curtain.rotation.y = x < 0 ? 0.18 : -0.18;
      this.scene.add(curtain);
    }

    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 4.2),
      new THREE.MeshBasicMaterial({ map: duskTexture() })
    );
    sky.position.set(0.4, 1.85, -6.4);
    this.scene.add(sky);

    const snow = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 3.2),
      new THREE.MeshBasicMaterial({ color: 0xd5dee6 })
    );
    snow.rotation.x = -Math.PI / 2;
    snow.position.set(0.4, 0.42, -5.0);
    this.scene.add(snow);

    const viggen = makeViggen();
    viggen.position.set(0.85, 0.78, -3.85);
    viggen.rotation.y = -0.55;
    viggen.scale.setScalar(1.85);
    this.scene.add(viggen);

    const barrack = roundedMesh(2.4, 0.95, 1.1, 0.02, new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 0.8 }));
    barrack.position.set(-1.55, 0.9, -5.35);
    this.scene.add(barrack);
    const hangarLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.02),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0 })
    );
    hangarLight.position.set(-1.2, 0.95, -4.78);
    this.scene.add(hangarLight);
    const hangarGlow = new THREE.PointLight(0xffc888, 0.6, 3, 1.6);
    hangarGlow.position.set(-1.2, 0.95, -4.6);
    this.scene.add(hangarGlow);
    this.addSnowfall();
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 0.28, 4),
      new THREE.MeshLambertMaterial({ color: 0xd8dee4 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(-1.45, 1.26, -5.15);
    this.scene.add(roof);

    const sill = roundedMesh(2.08, 0.045, 0.22, 0.008, this.woodMat);
    sill.position.set(0.55, 0.8, -2.52);
    sill.castShadow = true;
    sill.receiveShadow = true;
    this.scene.add(sill);

    this.addRadiator();
  }

  addRadiator() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xc9c4b6, roughness: 0.48, metalness: 0.22 });
    const body = roundedMesh(1.22, 0.46, 0.07, 0.01, mat);
    body.position.set(0.55, 0.4, -2.5);
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    for (let i = 0; i < 14; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.4, 0.09), mat);
      fin.position.set(0.02 + i * 0.082, 0.4, -2.48);
      fin.castShadow = true;
      this.scene.add(fin);
    }
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb7b1a4, roughness: 0.4, metalness: 0.45 });
    for (const x of [-0.02, 1.12]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 8), pipeMat);
      pipe.position.set(x, 0.16, -2.58);
      this.scene.add(pipe);
    }
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 10), pipeMat);
    valve.rotation.x = Math.PI / 2;
    valve.position.set(1.12, 0.58, -2.52);
    this.scene.add(valve);
  }

  addDesk() {
    const wood = this.woodMat;
    const top = roundedMesh(1.72, 0.045, 0.78, 0.014, wood);
    top.position.set(-2.12, 0.76, 0.16);
    top.castShadow = true;
    top.receiveShadow = true;
    this.scene.add(top);

    const apron = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 0.66), wood);
    apron.position.set(-2.12, 0.7, 0.16);
    this.scene.add(apron);

    for (const [x, z] of [[-2.86, -0.14], [-1.38, -0.14], [-2.86, 0.46], [-1.38, 0.46]]) {
      const leg = roundedMesh(0.045, 0.72, 0.045, 0.008, wood);
      leg.position.set(x, 0.36, z);
      leg.castShadow = true;
      this.scene.add(leg);
    }

    const drawer = roundedMesh(0.46, 0.12, 0.52, 0.01, wood);
    drawer.position.set(-1.62, 0.63, 0.16);
    this.scene.add(drawer);
    const pull = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.012, 0.018),
      new THREE.MeshStandardMaterial({ color: 0x6a6256, roughness: 0.4, metalness: 0.5 })
    );
    pull.position.set(-1.62, 0.63, 0.43);
    this.scene.add(pull);
    const drawer2 = roundedMesh(0.46, 0.16, 0.52, 0.01, wood);
    drawer2.position.set(-2.58, 0.58, 0.16);
    this.scene.add(drawer2);
    const pull2 = pull.clone();
    pull2.position.set(-2.58, 0.58, 0.43);
    this.scene.add(pull2);

    this.makeLamp(-2.68, 0.79, -0.22);
    this.makeTypewriter(-2.28, 0.8, -0.02);
    this.makeRadio(-1.58, 0.82, 0.4);
    this.makeCup(-1.86, 0.8, 0.32);

    this.addClickProp(folderMesh(0x8d9188, "ORDER"), [-2.72, 0.81, 0.4], "order", [0.4, 0.12, 0.3]);
    this.addClickProp(orderEnvelopeMesh(), [-2.28, 0.8, 0.46], "order", [0.32, 0.08, 0.22]);
    this.addClickProp(folderMesh(0x6a7858, "EFTER"), [-2.16, 0.81, 0.22], "efterflygning", [0.38, 0.1, 0.28]);
    this.addClickProp(envelopeMesh(), [-1.74, 0.8, 0.18], "must", [0.32, 0.08, 0.24]);
    const paperProp = newspaperMesh();
    this.addClickProp(paperProp, [-2.42, 0.8, 0.34], "tidning", [0.36, 0.16, 0.32]);
    this.addClickProp(paperStack(0xe8dcc0, 4), [-2.1, 0.8, -0.14], "brev", [0.32, 0.1, 0.24]);
    this.addClickProp(notebookMesh(), [-1.68, 0.8, -0.1], "dagbok", [0.26, 0.08, 0.3]);
    this.addClickProp(phoneMesh(), [-1.48, 0.86, 0.06], "telefon", [0.26, 0.18, 0.22]);

    this.unreadMarks = {};
    for (const key of ["order", "efterflygning", "must", "tidning", "brev", "telefon"]) {
      const gem = new THREE.Mesh(
        new THREE.TorusGeometry(0.022, 0.007, 6, 10),
        new THREE.MeshBasicMaterial({ color: 0xc4281c })
      );
      gem.rotation.x = Math.PI / 2;
      this.scene.add(gem);
      this.unreadMarks[key] = gem;
    }
    const spots = {
      order: [-2.78, 0.86, 0.48],
      efterflygning: [-2.0, 0.86, 0.22],
      must: [-1.62, 0.85, 0.18],
      tidning: [-2.58, 0.86, 0.5],
      brev: [-1.96, 0.85, -0.14],
      telefon: [-1.4, 0.98, 0.06],
    };
    for (const [key, pos] of Object.entries(spots)) this.unreadMarks[key].position.set(...pos);
  }

  loadFurniture() {
    const loader = new GLTFLoader();
    loader.load("assets/models/lampa/industrial_pipe_lamp_1k.gltf", (gltf) => {
      const lamp = gltf.scene;
      lamp.position.set(-2.68, 0.79, -0.22);
      lamp.scale.setScalar(0.9);
      lamp.rotation.y = 0.6;
      lamp.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      this.scene.add(lamp);
      if (this.fallbackLamp) this.fallbackLamp.visible = false;
    });
    loader.load("assets/models/stol/SchoolChair_01_1k.gltf", (gltf) => {
      const chair = gltf.scene;
      chair.position.set(-2.05, 0, 0.82);
      chair.rotation.y = Math.PI;
      chair.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      this.scene.add(chair);
      if (this.fallbackChair) this.fallbackChair.visible = false;
    });
  }

  addChair() {
    const wood = this.woodMat;
    this.fallbackChair = new THREE.Group();
    const seat = roundedMesh(0.4, 0.035, 0.38, 0.01, wood);
    seat.position.set(-2.05, 0.46, 0.78);
    seat.castShadow = true;
    this.fallbackChair.add(seat);
    const back = roundedMesh(0.4, 0.38, 0.03, 0.01, wood);
    back.position.set(-2.05, 0.68, 0.96);
    back.castShadow = true;
    this.fallbackChair.add(back);
    for (const [x, z] of [[-2.2, 0.64], [-1.9, 0.64], [-2.2, 0.92], [-1.9, 0.92]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.44, 6), wood);
      leg.position.set(x, 0.22, z);
      this.fallbackChair.add(leg);
    }
    this.scene.add(this.fallbackChair);
  }

  setUnread(map) {
    for (const [key, mesh] of Object.entries(this.unreadMarks || {})) mesh.visible = !!map[key];
  }

  makeLamp(x, y, z) {
    const metal = new THREE.MeshLambertMaterial({ color: 0x3a342c });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.025, 12), metal);
    base.position.set(x, y, z);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.32, 8), metal);
    stem.position.set(x + 0.04, y + 0.17, z);
    stem.rotation.z = -0.35;
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.1, 12, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xf3d7a0,
        emissive: 0xffb45a,
        emissiveIntensity: 1.35,
        roughness: 0.42,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      })
    );
    shade.position.set(x + 0.12, y + 0.34, z);
    shade.rotation.z = 0.5;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe0a8 })
    );
    bulb.position.set(x + 0.1, y + 0.3, z);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.42, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc888,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    cone.position.set(x + 0.14, y + 0.12, z - 0.02);
    cone.rotation.z = 0.35;
    this.fallbackLamp = new THREE.Group();
    this.fallbackLamp.add(base, stem, shade, bulb, cone);
    this.scene.add(this.fallbackLamp);
  }

  makeTypewriter(x, y, z) {
    const body = roundedMesh(0.34, 0.07, 0.26, 0.012, new THREE.MeshLambertMaterial({ color: 0x3c4450 }));
    body.position.set(x, y, z);
    body.castShadow = true;
    const keys = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.015, 0.12),
      new THREE.MeshLambertMaterial({ color: 0xe4dcc8 })
    );
    keys.position.set(x, y + 0.04, z + 0.04);
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.12, 0.008),
      new THREE.MeshLambertMaterial({ color: 0xf4efe2 })
    );
    paper.position.set(x, y + 0.1, z - 0.08);
    paper.rotation.x = -0.25;
    const roller = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8),
      new THREE.MeshLambertMaterial({ color: 0x2a2a2a })
    );
    roller.rotation.z = Math.PI / 2;
    roller.position.set(x, y + 0.05, z - 0.08);
    this.scene.add(body, keys, paper, roller);
  }

  makeRadio(x, y, z) {
    const body = roundedMesh(0.24, 0.13, 0.09, 0.012, new THREE.MeshLambertMaterial({ color: 0x6b3d28 }));
    body.position.set(x, y, z);
    body.castShadow = true;
    const grille = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 14),
      new THREE.MeshLambertMaterial({ color: 0x2a2118 })
    );
    grille.position.set(x - 0.05, y, z + 0.046);
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.028, 12),
      new THREE.MeshBasicMaterial({ color: 0xe7d7a4 })
    );
    dial.position.set(x + 0.055, y + 0.01, z + 0.046);
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.22, 5),
      new THREE.MeshLambertMaterial({ color: 0xb0b0b0 })
    );
    antenna.position.set(x + 0.1, y + 0.16, z);
    antenna.rotation.z = -0.4;
    this.scene.add(body, grille, dial, antenna);
  }

  makeCup(x, y, z) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.028, 0.065, 12),
      new THREE.MeshLambertMaterial({ color: 0xf0ebe2 })
    );
    cup.position.set(x, y, z);
    cup.castShadow = true;
    const coffee = new THREE.Mesh(
      new THREE.CircleGeometry(0.026, 12),
      new THREE.MeshLambertMaterial({ color: 0x3a2416 })
    );
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.set(x, y + 0.028, z);
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.018, 0.005, 6, 10, Math.PI),
      new THREE.MeshLambertMaterial({ color: 0xf0ebe2 })
    );
    handle.position.set(x + 0.034, y, z);
    handle.rotation.y = Math.PI / 2;
    this.scene.add(cup, coffee, handle);
  }

  addMapTable() {
    const wood = this.woodMat;
    const top = roundedMesh(1.88, 0.05, 1.16, 0.014, wood);
    top.position.set(0.45, 0.77, -1.55);
    top.castShadow = true;
    top.receiveShadow = true;
    this.scene.add(top);
    for (const [x, z] of [[-0.38, -2.02], [1.28, -2.02], [-0.38, -1.08], [1.28, -1.08]]) {
      const leg = roundedMesh(0.055, 0.74, 0.055, 0.008, wood);
      leg.position.set(x, 0.37, z);
      leg.castShadow = true;
      this.scene.add(leg);
    }

    new THREE.TextureLoader().load("assets/textures/karta-ostersjon.jpg", (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const map = new THREE.Mesh(
        new THREE.PlaneGeometry(1.62, 1.02),
        new THREE.MeshLambertMaterial({ map: tex })
      );
      map.rotation.x = -Math.PI / 2;
      map.position.set(0.45, 0.8, -1.55);
      map.receiveShadow = true;
      map.userData.action = "map";
      map.userData.tip = "karta";
      this.scene.add(map);
      this.clickables.push(map);
      this.hooks.onMapReady?.(map);
    });

    const slip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.17),
      new THREE.MeshLambertMaterial({ map: slipTexture(this.hooks.lage) })
    );
    slip.rotation.x = -Math.PI / 2;
    slip.rotation.z = -0.08;
    slip.position.set(1.16, 0.805, -1.12);
    this.scene.add(slip);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 0.18, 1.16),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(0.45, 0.84, -1.55);
    hit.userData.action = "map";
    hit.userData.tip = "karta";
    this.scene.add(hit);
    this.clickables.push(hit);
  }

  setPins(pins, karta) {
    this.pinGroup?.removeFromParent();
    this.pinGroup = new THREE.Group();
    this.pins = [];
    for (const pin of spreadPins(pins)) {
      const uv = projectPin(pin.lon, pin.lat, karta);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 8, 8),
        new THREE.MeshBasicMaterial({ color: pinColor(pin.sida) })
      );
      const x = 0.45 - 0.81 + uv.u * 1.62;
      const z = -1.55 - 0.51 + uv.v * 1.02;
      mesh.position.set(x, 0.825, z);
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 6, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hit.position.copy(mesh.position);
      hit.userData.pin = pin;
      hit.userData.action = "pin";
      this.pinGroup.add(mesh, hit);
      this.clickables.push(hit);
      this.pins.push(mesh);
    }
    this.scene.add(this.pinGroup);
  }

  addLocker() {
    this.locker = new THREE.Group();
    this.locker.position.set(3.22, 0, 0.02);

    const steel = this.metalMat;
    const dark = new THREE.MeshStandardMaterial({ color: 0x8d918a, roughness: 0.55, metalness: 0.25 });
    const carcass = [
      [0.02, 1.9, 0.9, 0.24, 0.95, 0],
      [0.48, 1.9, 0.02, 0.0, 0.95, -0.44],
      [0.48, 1.9, 0.02, 0.0, 0.95, 0.44],
      [0.5, 0.025, 0.9, 0.0, 1.89, 0],
      [0.5, 0.025, 0.9, 0.0, 0.02, 0],
      [0.46, 1.84, 0.018, 0.0, 0.95, 0],
    ];
    for (const [w, h, d, x, y, z] of carcass) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel);
      panel.position.set(x, y, z);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.locker.add(panel);
    }

    for (const z of [-0.22, 0.22]) {
      for (const y of [1.72, 1.52]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.016, 0.4), steel);
        shelf.position.set(0.0, y, z);
        shelf.receiveShadow = true;
        this.locker.add(shelf);
      }
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 0.38, 8),
        new THREE.MeshStandardMaterial({ color: 0xc5c8c2, metalness: 0.6, roughness: 0.3 })
      );
      rod.rotation.x = Math.PI / 2;
      rod.position.set(-0.02, 1.38, z);
      this.locker.add(rod);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.014, 0.24), steel);
      seat.position.set(-0.02, 0.4, z);
      this.locker.add(seat);
      for (const dx of [-0.1, 0.1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.38, 0.012), steel);
        leg.position.set(-0.02 + dx, 0.2, z);
        this.locker.add(leg);
      }
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.34), steel);
      shoe.position.set(0.0, 0.12, z);
      this.locker.add(shoe);
    }

    const helmet = makeHelmet();
    helmet.position.set(-0.08, 1.8, -0.22);
    helmet.rotation.y = 0;
    helmet.userData.tip = "hjalm";
    this.locker.add(helmet);
    this.clickables.push(helmet);
    const shirt = makeFlightSuitM87(this.fabricMat);
    shirt.position.set(-0.02, 1.22, -0.16);
    shirt.rotation.y = -Math.PI / 2;
    shirt.userData.tip = "flygdrakt";
    this.locker.add(shirt);
    this.clickables.push(shirt);
    const insulated = makeIsolerdraktM87(this.fabricMat);
    insulated.position.set(-0.02, 1.18, 0.16);
    insulated.rotation.y = -Math.PI / 2;
    insulated.userData.tip = "isolerdrakt";
    this.locker.add(insulated);
    this.clickables.push(insulated);

    this.doorPivot = this.makeLockerDoor(-1, steel, dark);
    this.doorPivotB = this.makeLockerDoor(1, steel, dark);
    this.locker.add(this.doorPivot, this.doorPivotB);

    const hasp = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.08, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xb7bbb4, metalness: 0.55, roughness: 0.35 })
    );
    hasp.position.set(-0.27, 0.95, 0);
    this.locker.add(hasp);

    const innerLight = new THREE.PointLight(0xfff6ea, 3.4, 3.4, 1.1);
    innerLight.position.set(-0.05, 1.4, 0);
    this.locker.add(innerLight);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 2.0, 1.05),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(-0.05, 0.98, 0);
    hit.userData.action = "locker";
    hit.userData.tip = "skap";
    this.locker.add(hit);
    this.clickables.push(hit);

    this.scene.add(this.locker);
    this.loadDoorPhoto();
  }

  makeLockerDoor(side, steel, dark) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.25, 0.95, side * 0.45);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.86, 0.448), steel);
    door.position.set(0, 0, -side * 0.224);
    door.castShadow = true;
    pivot.add(door);

    for (let i = 0; i < 3; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.2), dark);
      vent.position.set(-0.014, 0.8 - i * 0.026, -side * 0.215);
      vent.rotation.z = -0.35;
      pivot.add(vent);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.032, 0.09), dark);
    plate.position.set(-0.014, 0.68, -side * 0.215);
    pivot.add(plate);

    const braceMat = new THREE.MeshStandardMaterial({ color: 0xb4b8b1, roughness: 0.5, metalness: 0.26 });
    const zc = -side * 0.215;
    const face = 0.015;
    const zL = zc - 0.168;
    const zR = zc + 0.168;
    // INV 93156: V ovanför facket, lodrätt mittstag, spegelvänd V under facket. Diagonalerna korsar inte.
    doorBar(pivot, braceMat, face, 0.74, zL, 0.1, zc, 0.022);
    doorBar(pivot, braceMat, face, 0.74, zR, 0.1, zc, 0.022);
    doorBar(pivot, braceMat, face, 0.82, zc, -0.86, zc, 0.016);
    doorBar(pivot, braceMat, face, -0.54, zc, -0.86, zL, 0.022);
    doorBar(pivot, braceMat, face, -0.54, zc, -0.86, zR, 0.022);
    for (const [y, z] of [[0.74, zL], [0.74, zR], [0.82, zc], [0.1, zc], [-0.54, zc], [-0.86, zL], [-0.86, zR], [-0.86, zc]]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.022), braceMat);
      pad.position.set(0.012, y, z);
      pivot.add(pad);
    }

    const trayW = 0.3;
    const trayBack = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.42, trayW), steel);
    trayBack.position.set(0.012, -0.22, zc);
    pivot.add(trayBack);
    const trayTop = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, trayW), steel);
    trayTop.position.set(0.028, -0.015, zc);
    pivot.add(trayTop);
    const trayBottom = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, trayW), steel);
    trayBottom.position.set(0.03, -0.425, zc);
    pivot.add(trayBottom);
    for (const dz of [-0.147, 0.147]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.42, 0.007), steel);
      wall.position.set(0.034, -0.22, zc + dz);
      pivot.add(wall);
    }
    for (let i = 0; i < 4; i++) {
      const y = -0.385 + i * 0.092;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.006, 0.286), braceMat);
      shelf.position.set(0.032, y, zc);
      shelf.rotation.z = -0.32;
      pivot.add(shelf);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.048, 0.286), braceMat);
      lip.position.set(0.054, y + 0.018, zc);
      pivot.add(lip);
    }

    if (side > 0) {
      this.photoGroup = new THREE.Group();
      this.photoGroup.position.set(0.024, 0.48, zc);
      this.photoGroup.userData.tip = "foto";
      pivot.add(this.photoGroup);
      this.clickables.push(this.photoGroup);
    }
    return pivot;
  }

  loadDoorPhoto() {
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.36),
      new THREE.MeshLambertMaterial({ color: 0xe8e0d0, side: THREE.DoubleSide })
    );
    paper.rotation.y = Math.PI / 2;
    this.photoGroup.add(paper);

    const placePhoto = (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      // Dörrens insida vänds mot kameran. Ingen spegling, så texten står rätt.
        const photo = new THREE.Mesh(
          new THREE.PlaneGeometry(0.2, 0.34),
          new THREE.MeshBasicMaterial({
            map: tex,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -4,
          })
        );
      photo.rotation.y = Math.PI / 2;
      photo.position.x = 0.004;
      this.photoGroup.add(photo);
      this.addTape();
    };

    new THREE.TextureLoader().load(
      "assets/madeleine.jpg",
      (tex) => placePhoto(tex),
      undefined,
      () => {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 448;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#cfc6b2";
        ctx.fillRect(0, 0, 256, 448);
        ctx.fillStyle = "#4a4336";
        ctx.font = "28px Courier New";
        ctx.textAlign = "center";
        ctx.fillText("foto saknas", 128, 230);
        placePhoto(new THREE.CanvasTexture(canvas));
      }
    );
  }

  addTape() {
    const tapeMat = new THREE.MeshBasicMaterial({
      color: 0xe6d7a2,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });
    const spots = [
      [-0.1, 0.19, 0.55],
      [0.1, 0.19, -0.55],
      [-0.1, -0.19, -0.45],
      [0.1, -0.19, 0.4],
    ];
    for (const [z, y, rot] of spots) {
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.024), tapeMat);
      tape.position.set(0.006, y, z);
      tape.rotation.y = Math.PI / 2;
      tape.rotation.z = rot;
      this.photoGroup.add(tape);
    }
  }

  addBed() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x8d9388, roughness: 0.4, metalness: 0.42 });
    const cx = -3.02;
    const z0 = -2.12;
    const z1 = -0.22;
    const posts = [
      [-3.4, z0],
      [-2.64, z0],
      [-3.4, z1],
      [-2.64, z1],
    ];
    for (const [x, z] of posts) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.78, 10), metal);
      post.position.set(x, 0.89, z);
      post.castShadow = true;
      this.scene.add(post);
    }
    for (const y of [0.42, 1.28, 1.72]) {
      for (const z of [z0, z1]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.76, 8), metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, y, z);
        this.scene.add(rail);
      }
      for (const x of [-3.4, -2.64]) {
        const side = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, z1 - z0, 8), metal);
        side.rotation.x = Math.PI / 2;
        side.position.set(x, y, (z0 + z1) / 2);
        this.scene.add(side);
      }
    }

    const pillowMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.86 });
    for (const [y, spreadY] of [[0.5, 0.56], [1.36, 1.42]]) {
      const mattress = roundedMesh(0.74, 0.1, 1.78, 0.02, new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 }));
      mattress.position.set(cx, y, (z0 + z1) / 2);
      mattress.receiveShadow = true;
      this.scene.add(mattress);
      const spread = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.7), this.checkMat);
      spread.rotation.x = -Math.PI / 2;
      spread.position.set(cx, spreadY, (z0 + z1) / 2 + 0.02);
      spread.receiveShadow = true;
      this.scene.add(spread);
      const pillow = roundedMesh(0.42, 0.08, 0.26, 0.03, pillowMat);
      pillow.position.set(cx, spreadY + 0.02, z0 + 0.22);
      pillow.castShadow = true;
      this.scene.add(pillow);
    }

    const blanket = drapedCloth(0.7, 0.85, 12, 14, this.clothMat, 0.016, 12);
    blanket.rotation.x = -Math.PI / 2;
    blanket.position.set(cx, 0.59, -0.85);
    blanket.castShadow = true;
    this.scene.add(blanket);
    const upperBlanket = drapedCloth(0.68, 0.7, 10, 12, this.clothMat, 0.014, 12);
    upperBlanket.rotation.x = -Math.PI / 2;
    upperBlanket.position.set(cx + 0.02, 1.45, -0.95);
    this.scene.add(upperBlanket);

    for (let i = 0; i < 8; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 5, 8), metal);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(-2.72, 0.4, z0 + 0.25 + i * 0.2);
      this.scene.add(coil);
    }

    for (let i = 0; i < 4; i++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), metal);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(-2.48, 0.38 + i * 0.32, z1 - 0.08);
      this.scene.add(rung);
    }
    for (const x of [-2.64, -2.32]) {
      const stile = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.35, 6), metal);
      stile.position.set(x, 0.7, z1 - 0.08);
      this.scene.add(stile);
    }

    const jacket = makeFieldJacket(this.fabricMat);
    jacket.position.set(-2.28, 0.92, z1 + 0.16);
    jacket.rotation.y = 1.15;
    jacket.rotation.z = -0.06;
    jacket.userData.tip = "jacka";
    this.scene.add(jacket);
    this.clickables.push(jacket);
    const jacketLight = new THREE.PointLight(0xffe6c8, 0.55, 1.8, 1.5);
    jacketLight.position.set(-2.2, 1.15, -0.05);
    this.scene.add(jacketLight);

    const chestMat = new THREE.MeshStandardMaterial({ color: 0x4a463c, roughness: 0.8 });
    for (const z of [-1.7, -0.85]) {
      const chest = roundedMesh(0.42, 0.28, 0.55, 0.012, chestMat);
      chest.position.set(cx, 0.14, z);
      chest.castShadow = true;
      this.scene.add(chest);
    }

    const shelfMat = new THREE.MeshStandardMaterial({ color: 0x7d8678, roughness: 0.48, metalness: 0.3 });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.7), shelfMat);
    shelf.position.set(-3.48, 1.15, -1.2);
    this.scene.add(shelf);
    const shelf2 = shelf.clone();
    shelf2.position.y = 1.48;
    this.scene.add(shelf2);
    const tin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xb7a15a, roughness: 0.45, metalness: 0.3 })
    );
    tin.position.set(-3.46, 1.53, -1.05);
    this.scene.add(tin);
  }

  addWallDetails() {
    const cal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.48),
      new THREE.MeshLambertMaterial({ map: calendarTexture() })
    );
    cal.position.set(-1.2, 1.68, -2.68);
    this.scene.add(cal);

  }

  addArchitecture() {
    const trim = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.7 });
    const moldings = [
      [7.1, 0.045, 0.06, 0, 2.54, -2.66, 0],
      [7.1, 0.045, 0.06, 0, 2.54, 2.66, 0],
      [0.06, 0.045, 5.3, -3.56, 2.54, 0, 0],
      [0.06, 0.045, 5.3, 3.56, 2.54, 0, 0],
    ];
    for (const [w, h, d, x, y, z] of moldings) {
      const list = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trim);
      list.position.set(x, y, z);
      this.scene.add(list);
    }

    const base = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.75 });
    for (const [w, d, x, z] of [
      [7.1, 0.03, 0, -2.67],
      [7.1, 0.03, 0, 2.67],
      [0.03, 5.3, -3.57, 0],
      [0.03, 5.3, 3.57, 0],
    ]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), base);
      skirt.position.set(x, 0.04, z);
      this.scene.add(skirt);
    }

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.46, 0.02),
      new THREE.MeshStandardMaterial({ map: corkTexture(), roughness: 0.9 })
    );
    board.position.set(-2.15, 1.62, -2.66);
    this.scene.add(board);
    const frameMat = this.woodMat;
    for (const [w, h, x, y] of [
      [0.66, 0.025, -2.15, 1.86],
      [0.66, 0.025, -2.15, 1.38],
      [0.025, 0.5, -2.47, 1.62],
      [0.025, 0.5, -1.83, 1.62],
    ]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.025), frameMat);
      edge.position.set(x, y, -2.65);
      this.scene.add(edge);
    }
    const notes = [
      [-2.28, 1.7, 0.16, 0.12, "#f3ead2", -0.08],
      [-2.05, 1.66, 0.14, 0.18, "#efe4c4", 0.06],
      [-2.22, 1.5, 0.18, 0.1, "#e7d7a8", 0.04],
    ];
    for (const [x, y, w, h, color, rot] of notes) {
      const note = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
      );
      note.position.set(x, y, -2.645);
      note.rotation.z = rot;
      this.scene.add(note);
      const pin = new THREE.Mesh(
        new THREE.SphereGeometry(0.008, 6, 6),
        new THREE.MeshStandardMaterial({ color: 0x8a3030, roughness: 0.4 })
      );
      pin.position.set(x, y + h * 0.35, -2.64);
      this.scene.add(pin);
    }

    const wear = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x6a5a42, transparent: true, opacity: 0.18, roughness: 1 })
    );
    wear.rotation.x = -Math.PI / 2;
    wear.position.set(-1.7, 0.008, 0.55);
    this.scene.add(wear);
  }

  addDeskLabel(text, x, y, z) {
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.065),
      new THREE.MeshBasicMaterial({ map: labelTexture(text, "#1c1914"), transparent: true })
    );
    label.position.set(x, y, z);
    label.rotation.x = -0.55;
    this.scene.add(label);
  }

  addClickProp(mesh, pos, action, hitSize) {
    mesh.position.set(...pos);
    mesh.traverse((child) => {
      if (child.isMesh) child.castShadow = true;
    });
    mesh.userData.action = action;
    mesh.userData.tip = action;
    this.scene.add(mesh);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(...hitSize),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(pos[0], pos[1] + 0.03, pos[2]);
    hit.userData.action = action;
    hit.userData.tip = action;
    this.scene.add(hit);
    this.clickables.push(mesh, hit);
  }

  initMaterials() {
    this.floorMat = new THREE.MeshPhysicalMaterial({
      map: concreteTexture(),
      roughness: 0.86,
      metalness: 0.02,
      clearcoat: 0.08,
      clearcoatRoughness: 0.7,
    });
    this.wallMat = new THREE.MeshPhysicalMaterial({
      map: wallTexture(),
      color: 0xe7e2d6,
      roughness: 0.9,
      metalness: 0,
    });
    this.woodMat = new THREE.MeshPhysicalMaterial({
      map: woodTexture(),
      color: 0xcbb79a,
      roughness: 0.55,
      metalness: 0.02,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
    });
    this.fabricMat = new THREE.MeshPhysicalMaterial({
      map: flightClothTexture(),
      color: 0xd7dcc4,
      roughness: 0.86,
      metalness: 0,
      sheen: 0.45,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(0x8d9470),
      side: THREE.DoubleSide,
    });
    this.metalMat = new THREE.MeshPhysicalMaterial({
      map: scratchedMetalTexture(),
      color: 0xd8dbd4,
      roughness: 0.48,
      metalness: 0.42,
      clearcoat: 0.08,
      clearcoatRoughness: 0.5,
    });
    this.clothMat = new THREE.MeshPhysicalMaterial({
      map: blanketTexture(),
      color: 0xd2b79a,
      roughness: 0.92,
      metalness: 0,
      sheen: 0.6,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0x6a4630),
      side: THREE.DoubleSide,
    });
    this.checkMat = new THREE.MeshPhysicalMaterial({
      map: checkTexture(),
      roughness: 0.88,
      metalness: 0,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xd5e2f0),
    });
    this.paperMat = new THREE.MeshPhysicalMaterial({
      color: 0xf3ead2,
      roughness: 0.9,
      metalness: 0,
    });
  }

  setupComposer() {
    this.composer = null;
    if (this.mobile) return;
    try {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const ssao = new SSAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
      ssao.kernelRadius = 0.22;
      ssao.minDistance = 0.0015;
      ssao.maxDistance = 0.14;
      composer.addPass(ssao);
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.12, 0.3, 0.92);
      composer.addPass(bloom);
      const bokeh = new BokehPass(this.scene, this.camera, { focus: 1.6, aperture: 0.00012, maxblur: 0.006 });
      bokeh.enabled = false;
      composer.addPass(bokeh);
      composer.addPass(new OutputPass());
      const film = new ShaderPass(FILM_SHADER);
      composer.addPass(film);
      this.composer = composer;
      this.ssao = ssao;
      this.bloom = bloom;
      this.bokeh = bokeh;
      this.film = film;
    } catch (err) {
      console.warn("Efterbehandling kunde inte startas", err);
      this.composer = null;
    }
  }

  loadPbr() {
    const loader = new THREE.TextureLoader();
    const ktx2 = new KTX2Loader()
      .setTranscoderPath("js/vendor/libs/basis/")
      .detectSupport(this.renderer);
    let pending = 1;
    const done = () => {
      pending -= 1;
      this.hooks.onProgress?.(Math.max(0.15, 1 - pending / 24));
      if (pending <= 0) this.hooks.onReady?.();
    };
    const finish = (tex, repeat, color, onLoad) => {
      tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat, repeat);
      tex.anisotropy = this.mobile ? 1 : 8;
      onLoad(tex);
      done();
    };
    const apply = (url, repeat, color, onLoad) => {
      pending += 1;
      const packed = url.replace("/pbr/", "/ktx2/").replace(".webp", ".ktx2");
      ktx2.load(packed, (tex) => finish(tex, repeat, color, onLoad), undefined, () => {
        loader.load(url, (tex) => finish(tex, repeat, color, onLoad), undefined, () => done());
      });
    };
    const bind = (mat, prefix, repeat, normalScale) => {
      apply(`assets/textures/pbr/${prefix}.webp`, repeat, true, (tex) => {
        mat.map = tex;
        mat.needsUpdate = true;
      });
      apply(`assets/textures/pbr/${prefix}-normal.webp`, repeat, false, (tex) => {
        mat.normalMap = tex;
        mat.normalScale = new THREE.Vector2(normalScale, normalScale);
        mat.needsUpdate = true;
      });
      apply(`assets/textures/pbr/${prefix}-rough.webp`, repeat, false, (tex) => {
        mat.roughnessMap = tex;
        mat.needsUpdate = true;
      });
      if (!this.mobile) {
        apply(`assets/textures/pbr/${prefix}-ao.webp`, repeat, false, (tex) => {
          mat.aoMap = tex;
          mat.aoMapIntensity = 0.7;
          mat.needsUpdate = true;
        });
      }
    };
    bind(this.wallMat, "puts", 2.2, 0.85);
    bind(this.floorMat, "betong", 4.5, 0.7);
    bind(this.woodMat, "tra", 1.6, 0.55);
    // Skåpplåten ska vara slät ljusgrå, inte korrugerad jalusi.
    this.metalMat.normalScale = new THREE.Vector2(0.15, 0.15);
    apply("assets/textures/pbr/ylle.webp", 2.2, true, (tex) => {
      this.clothMat.map = tex;
      this.clothMat.color = new THREE.Color(0xc9a27a);
      this.clothMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/ylle-normal.webp", 2.2, false, (tex) => {
      this.clothMat.normalMap = tex;
      this.clothMat.normalScale = new THREE.Vector2(0.6, 0.6);
      this.clothMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/ylle-rough.webp", 2.2, false, (tex) => {
      this.clothMat.roughnessMap = tex;
      this.clothMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/tyg-normal.webp", 2.4, false, (tex) => {
      this.fabricMat.normalMap = tex;
      this.fabricMat.normalScale = new THREE.Vector2(0.7, 0.7);
      this.checkMat.normalMap = tex;
      this.checkMat.normalScale = new THREE.Vector2(0.35, 0.35);
      this.fabricMat.needsUpdate = true;
      this.checkMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/papper.webp", 1, true, (tex) => {
      this.paperMat.map = tex;
      this.paperMat.needsUpdate = true;
    });
    this.scene.traverse((obj) => {
      if (obj.isMesh && obj.geometry?.attributes?.uv && !obj.geometry.attributes.uv1) {
        obj.geometry.setAttribute("uv1", obj.geometry.attributes.uv);
      }
    });
    new RGBELoader().load("assets/hdri/kvall.hdr", (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromEquirectangular(tex).texture;
      this.scene.environmentIntensity = this.mobile ? 0.28 : 0.42;
      tex.dispose();
      pmrem.dispose();
      done();
    }, undefined, () => done());
    this.addCornerDirt();
    this.loadLightmaps();
  }

  loadLightmaps() {
    const loader = new THREE.TextureLoader();
    const cache = {};
    this.scene.traverse((obj) => {
      const key = obj.userData?.lightmap;
      if (!obj.isMesh || !key) return;
      const apply = (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.channel = 0;
        const mat = obj.material.clone();
        mat.lightMap = tex;
        mat.lightMapIntensity = 0.85;
        obj.material = mat;
      };
      if (cache[key]) apply(cache[key]);
      else loader.load(`assets/textures/lightmaps/${key}.webp`, (tex) => {
        cache[key] = tex;
        apply(tex);
      });
    });
  }

  addDust() {
    const count = this.mobile ? 36 : 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -2.45 + Math.random() * 0.7;
      positions[i * 3 + 1] = 0.82 + Math.random() * 0.55;
      positions[i * 3 + 2] = -0.05 + Math.random() * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.dust = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xffe2b8,
        size: 0.012,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.scene.add(this.dust);
  }

  addCornerDirt() {
    const dirt = new THREE.MeshStandardMaterial({
      color: 0x3a342c,
      transparent: true,
      opacity: 0.22,
      roughness: 1,
      depthWrite: false,
    });
    for (const [x, z, sx, sz] of [
      [-3.2, -2.35, 0.7, 0.55],
      [3.15, -2.35, 0.7, 0.55],
      [-3.2, 2.3, 0.7, 0.55],
      [3.15, 2.3, 0.7, 0.55],
    ]) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), dirt);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, 0.014, z);
      this.scene.add(patch);
    }
  }

  addSnowfall() {
    const count = this.mobile ? 80 : 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -1.2 + Math.random() * 3.4;
      positions[i * 3 + 1] = 0.3 + Math.random() * 2.2;
      positions[i * 3 + 2] = -5.6 + Math.random() * 2.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.snow = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xf4f7fb, size: 0.035, transparent: true, opacity: 0.85 })
    );
    this.scene.add(this.snow);
  }

  addClutter() {
    const plastic = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.6 });

    const addOutlet = (x, y, z, ry) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.012), plastic);
      plate.position.set(x, y, z);
      plate.rotation.y = ry;
      this.scene.add(plate);
      for (const dx of [-0.016, 0.016]) {
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.008, 8), dark);
        hole.position.set(x + Math.cos(ry) * dx, y, z + Math.sin(ry) * 0.008);
        hole.rotation.y = ry;
        this.scene.add(hole);
      }
    };
    addOutlet(-3.56, 0.32, 0.7, Math.PI / 2);
    addOutlet(1.7, 0.34, -2.655, 0);

    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.016), plastic);
    sw.position.set(-3.56, 1.25, 1.6);
    sw.rotation.y = Math.PI / 2;
    this.scene.add(sw);
    const toggle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, 0.018), dark);
    toggle.position.set(-3.54, 1.26, 1.6);
    this.scene.add(toggle);

    const bin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.11, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0x4a5248, roughness: 0.7 })
    );
    bin.position.set(-1.15, 0.14, 0.85);
    bin.castShadow = true;
    this.scene.add(bin);

    const ash = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.04, 0.028, 12),
      new THREE.MeshStandardMaterial({ color: 0x5c4034, roughness: 0.4 })
    );
    ash.position.set(-1.92, 0.8, 0.4);
    ash.castShadow = true;
    this.scene.add(ash);
    const ashInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 12),
      new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.8 })
    );
    ashInner.rotation.x = -Math.PI / 2;
    ashInner.position.set(-1.92, 0.815, 0.4);
    this.scene.add(ashInner);

    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.13, 6),
      new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.4 })
    );
    pen.rotation.z = Math.PI / 2;
    pen.rotation.y = 0.4;
    pen.position.set(-2.22, 0.79, 0.4);
    this.scene.add(pen);

    for (let i = 0; i < 4; i++) {
      const clip = new THREE.Mesh(
        new THREE.TorusGeometry(0.008, 0.0016, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0xb0b4b8, metalness: 0.7, roughness: 0.3 })
      );
      clip.rotation.x = Math.PI / 2;
      clip.position.set(-1.78 + i * 0.018, 0.788, 0.42);
      this.scene.add(clip);
    }

    const pack = roundedMesh(0.055, 0.018, 0.085, 0.004, new THREE.MeshStandardMaterial({ color: 0xc4b48a, roughness: 0.7 }));
    pack.position.set(-2.42, 0.795, 0.42);
    pack.rotation.y = 0.3;
    this.scene.add(pack);

    const glasses = roundedMesh(0.14, 0.028, 0.055, 0.008, new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 0.55 }));
    glasses.position.set(-2.7, 0.8, 0.4);
    glasses.rotation.y = -0.2;
    this.scene.add(glasses);

    for (let i = 0; i < 4; i++) {
      const paper = new THREE.Mesh(
        new THREE.PlaneGeometry(0.15, 0.2),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0xf3ead2 : 0xe7dcc0, roughness: 0.92 })
      );
      paper.rotation.x = -Math.PI / 2;
      paper.rotation.z = -0.25 + i * 0.12;
      paper.position.set(-2.38 + i * 0.04, 0.786 + i * 0.002, 0.02);
      this.scene.add(paper);
    }

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.72 });
    const jambs = [
      [0.08, 2.12, 0.1, -2.28, 1.06, -2.64],
      [0.08, 2.12, 0.1, -1.42, 1.06, -2.64],
      [0.94, 0.08, 0.1, -1.85, 2.1, -2.64],
    ];
    for (const [w, h, d, x, y, z] of jambs) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
      jamb.position.set(x, y, z);
      this.scene.add(jamb);
    }
    const door = roundedMesh(0.82, 2.02, 0.05, 0.01, this.woodMat);
    door.position.set(-1.85, 1.02, -2.62);
    door.castShadow = true;
    this.scene.add(door);
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a8478, metalness: 0.55, roughness: 0.35 })
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.set(-1.52, 1.02, -2.58);
    this.scene.add(handle);

    const hook2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.03, 0.007, 6, 10, Math.PI),
      dark
    );
    hook2.position.set(-3.55, 1.55, -0.4);
    hook2.rotation.y = Math.PI / 2;
    this.scene.add(hook2);
  }

  bind() {
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (ev) => {
      if (ev.target && ["INPUT", "TEXTAREA"].includes(ev.target.tagName)) return;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(ev.code)) {
        ev.preventDefault();
      }
      this.keys.add(ev.code);
    });
    window.addEventListener("keyup", (ev) => this.keys.delete(ev.code));
    window.addEventListener("blur", () => this.keys.clear());
    document.addEventListener("mousemove", (ev) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.yaw -= ev.movementX * 0.0022;
      this.pitch -= ev.movementY * 0.0022;
      this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch));
    });
    this.canvas.addEventListener("pointerdown", (ev) => {
      this.down = { x: ev.clientX, y: ev.clientY, t: Date.now() };
      if (this.mobile || document.pointerLockElement !== this.canvas) {
        this.lookDrag = { x: ev.clientX, y: ev.clientY };
      }
    });
    this.canvas.addEventListener("pointermove", (ev) => {
      const lookZone = !this.mobile || ev.clientX > window.innerWidth * 0.42;
      if (this.lookDrag && lookZone && document.pointerLockElement !== this.canvas) {
        const scale = this.mobile ? 0.005 : 0.004;
        this.yaw -= (ev.clientX - this.lookDrag.x) * scale;
        this.pitch -= (ev.clientY - this.lookDrag.y) * scale;
        this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch));
        this.lookDrag = { x: ev.clientX, y: ev.clientY };
      }
      if (!this.mobile && document.pointerLockElement !== this.canvas) this.hover(ev);
    });
    this.canvas.addEventListener("pointerup", (ev) => {
      this.lookDrag = null;
      if (!this.down) return;
      const dx = ev.clientX - this.down.x;
      const dy = ev.clientY - this.down.y;
      const dt = Date.now() - this.down.t;
      this.down = null;
      if (Math.hypot(dx, dy) > 10 || dt > 700) return;
      if (!this.mobile && document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
      }
      this.pick(ev);
    });
  }

  lookAtPoint(target) {
    const dx = target[0] - this.camera.position.x;
    const dy = target[1] - this.camera.position.y;
    const dz = target[2] - this.camera.position.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  blocked(x, z) {
    const r = 0.26;
    if (x < -3.32 + r || x > 3.32 - r || z < -2.42 + r || z > 2.42 - r) return true;
    const boxes = [
      [-3.5, -2.5, -2.22, -0.08],
      [2.82, 3.55, -0.52, 0.58],
      [-3.08, -1.18, -0.3, 0.6],
      [-0.58, 1.48, -2.22, -0.9],
      [-2.32, -1.78, 0.52, 1.08],
    ];
    return boxes.some(([x0, x1, z0, z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
  }

  walk(dt) {
    let ix = 0;
    let iz = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
    ix += this.moveAxis.x;
    iz += this.moveAxis.y;
    if (!ix && !iz) return;
    const len = Math.hypot(ix, iz) || 1;
    ix /= len;
    iz /= len;
    const speed = 1.55 * dt;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = (ix * cos + iz * sin) * speed;
    const dz = (-ix * sin + iz * cos) * speed;
    const x = this.camera.position.x;
    const z = this.camera.position.z;
    if (!this.blocked(x + dx, z)) this.camera.position.x = x + dx;
    if (!this.blocked(this.camera.position.x, z + dz)) this.camera.position.z = z + dz;
    this.camera.position.y = this.eye;
  }

  hover(ev) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const tip = this.tipFromHits(this.raycaster.intersectObjects(this.clickables, true));
    this.hooks.onHover?.(tip, ev.clientX, ev.clientY);
  }

  tipFromHits(hits) {
    for (const hit of hits) {
      let obj = hit.object;
      while (obj && !obj.userData.tip && !obj.userData.action) obj = obj.parent;
      if (obj?.userData.tip) return obj.userData.tip;
      if (obj?.userData.action) return obj.userData.action;
    }
    return null;
  }

  pick(ev) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    if (document.pointerLockElement === this.canvas || this.mobile) {
      this.pointer.set(0, 0);
    }
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickables, true);
    if (!hits.length) return;
    let obj = hits[0].object;
    while (obj && !obj.userData.action && !obj.userData.pin) obj = obj.parent;
    if (!obj) return;
    if (obj.userData.action === "pin" || obj.userData.pin) {
      this.hooks.onPin?.(obj.userData.pin);
      return;
    }
    if (obj.userData.action === "locker") {
      this.toggleLocker();
      return;
    }
    if (obj.userData.action === "map") {
      this.focus("map");
      return;
    }
    if (obj.userData.action) this.hooks.onCategory?.(obj.userData.action);
  }

  toggleLocker() {
    this.lockerOpen = !this.lockerOpen;
    this.focus(this.lockerOpen ? "lockerOpen" : "locker");
  }

  focus(name) {
    const view = FOCUS[name] || FOCUS.room;
    if (this.bokeh) {
      this.bokeh.enabled = name !== "room";
      const dist = Math.hypot(view.pos[0] - view.target[0], view.pos[1] - view.target[1], view.pos[2] - view.target[2]);
      this.bokeh.uniforms.focus.value = dist;
    }
    this.anim = {
      t: 0,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...view.pos),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...view.target),
    };
    this.controls.target.set(...view.target);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.ssao?.setSize(w, h);
    this.bloom?.setSize(w, h);
    this.bokeh?.setSize(w, h);
  }

  tick() {
    const dt = this.clock.getDelta();
    if (this.anim) {
      this.anim.t = Math.min(1, this.anim.t + dt * 1.5);
      const k = 1 - Math.pow(1 - this.anim.t, 3);
      this.camera.position.lerpVectors(this.anim.fromPos, this.anim.toPos, k);
      this.controls.target.lerpVectors(this.anim.fromTarget, this.anim.toTarget, k);
      this.camera.lookAt(this.controls.target);
      if (this.anim.t >= 1) {
        this.anim = null;
        this.lookAtPoint([this.controls.target.x, this.controls.target.y, this.controls.target.z]);
      }
    } else {
      this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
      this.walk(Math.min(dt, 0.05));
      if (document.pointerLockElement === this.canvas || this.mobile) {
        this.pointer.set(0, 0);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const tip = this.tipFromHits(this.raycaster.intersectObjects(this.clickables, true));
        this.hooks.onHover?.(tip, window.innerWidth / 2, window.innerHeight / 2);
      }
    }
    const doorTarget = this.lockerOpen ? DOOR_OPEN : 0;
    if (this.doorPivot) {
      this.doorPivot.rotation.y += (doorTarget - this.doorPivot.rotation.y) * Math.min(1, dt * 6);
    }
    if (this.doorPivotB) {
      const other = this.lockerOpen ? -DOOR_OPEN : 0;
      this.doorPivotB.rotation.y += (other - this.doorPivotB.rotation.y) * Math.min(1, dt * 6);
    }
    if (this.snow) {
      const pos = this.snow.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 0.012;
        if (y < 0.2) y = 2.4;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
    if (this.dust) {
      const pos = this.dust.geometry.attributes.position;
      const t = this.clock.elapsedTime;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, 0.84 + ((pos.getY(i) - 0.84 + 0.0015) % 0.52));
        pos.setX(i, pos.getX(i) + Math.sin(t + i) * 0.0004);
      }
      pos.needsUpdate = true;
    }
    if (this.film) this.film.uniforms.time.value = this.clock.elapsedTime;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  setActive(on) {
    this.canvas.classList.toggle("hidden", !on);
    this.controls.enabled = false;
    if (on) this.resize();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}

function pinColor(sida) {
  const s = String(sida || "");
  if (s.startsWith("Sverige")) return 0x2f6fbf;
  if (s.startsWith("Civil")) return 0xc4a035;
  return 0xc4332a;
}

export function projectPin(lon, lat, karta) {
  const m = karta.marginal;
  const u = (m.vanster + ((lon - karta.lonMin) / (karta.lonMax - karta.lonMin)) * (karta.bredd - m.vanster - m.hoger)) / karta.bredd;
  const v = (m.topp + ((karta.latMax - lat) / (karta.latMax - karta.latMin)) * (karta.hojd - m.topp - m.botten)) / karta.hojd;
  return { u, v };
}

export function pinClass(sida) {
  const s = String(sida || "");
  if (s.startsWith("Sverige")) return "sv";
  if (s.startsWith("Civil")) return "civ";
  return "fi";
}

function spreadPins(pins) {
  const groups = new Map();
  for (const pin of pins) {
    const key = `${pin.lat.toFixed(3)},${pin.lon.toFixed(3)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(pin);
  }
  const out = [];
  for (const group of groups.values()) {
    group.forEach((pin, i) => {
      if (group.length === 1) {
        out.push(pin);
        return;
      }
      const ang = (i / group.length) * Math.PI * 2;
      out.push({
        ...pin,
        lon: pin.lon + Math.cos(ang) * 0.035,
        lat: pin.lat + Math.sin(ang) * 0.022,
      });
    });
  }
  return out;
}

function roundedMesh(w, h, d, r, mat) {
  return new THREE.Mesh(roundedBoxGeometry(w, h, d, r), mat);
}

function roundedBoxGeometry(w, h, d, r) {
  const radius = Math.min(r, w / 2 - 0.001, d / 2 - 0.001, h / 2 - 0.001);
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + w - radius, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + radius);
  shape.lineTo(x + w, y + d - radius);
  shape.quadraticCurveTo(x + w, y + d, x + w - radius, y + d);
  shape.lineTo(x + radius, y + d);
  shape.quadraticCurveTo(x, y + d, x, y + d - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, h - radius * 2),
    bevelEnabled: true,
    bevelThickness: radius,
    bevelSize: radius,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

function folderMesh(color, label) {
  const g = new THREE.Group();
  g.add(roundedMesh(0.34, 0.028, 0.26, 0.006, new THREE.MeshLambertMaterial({ color })));
  const stamp = new THREE.Mesh(
    new THREE.PlaneGeometry(label === "ORDER" ? 0.3 : 0.14, label === "ORDER" ? 0.1 : 0.04),
    new THREE.MeshBasicMaterial({ map: labelTexture(label, label === "ORDER" ? "#9e1b1b" : "#243024"), transparent: true })
  );
  if (label === "ORDER") {
    stamp.position.set(0, 0.045, 0.135);
    stamp.rotation.x = -0.15;
  } else {
    stamp.rotation.x = -Math.PI / 2;
    stamp.position.y = 0.016;
  }
  g.add(stamp);
  return g;
}

function orderEnvelopeMesh() {
  const g = new THREE.Group();
  g.add(roundedMesh(0.3, 0.016, 0.2, 0.004, new THREE.MeshLambertMaterial({ color: 0xc4b48a })));
  const stamp = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.09),
    new THREE.MeshBasicMaterial({ map: labelTexture("ORDER", "#9e1b1b"), transparent: true })
  );
  stamp.rotation.x = -Math.PI / 2;
  stamp.position.y = 0.012;
  g.add(stamp);
  return g;
}

function envelopeMesh() {
  const g = new THREE.Group();
  g.add(roundedMesh(0.28, 0.018, 0.18, 0.004, new THREE.MeshLambertMaterial({ color: 0x8a5a32 })));
  const seal = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 12),
    new THREE.MeshLambertMaterial({ color: 0x7a1d1d })
  );
  seal.rotation.x = -Math.PI / 2;
  seal.position.y = 0.012;
  g.add(seal);
  return g;
}

function doorBar(pivot, mat, x, y1, z1, y2, z2, thick = 0.016) {
  const dy = y2 - y1;
  const dz = z2 - z1;
  const len = Math.hypot(dy, dz);
  const group = new THREE.Group();
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.009, len, thick * 0.5), mat);
  const flangeA = new THREE.Mesh(new THREE.BoxGeometry(0.0035, len, 0.003), mat);
  const flangeB = flangeA.clone();
  flangeA.position.set(-0.002, 0, thick * 0.28);
  flangeB.position.set(-0.002, 0, -thick * 0.28);
  group.add(ridge, flangeA, flangeB);
  group.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
  group.rotation.x = Math.atan2(dz, dy);
  pivot.add(group);
  return group;
}

function newspaperMesh() {
  const g = paperStack(0xe7e0cc, 3);
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xf4f0e4, roughness: 0.82 })
  );
  front.rotation.x = -Math.PI / 2;
  front.position.set(0, 0.026, 0);
  g.add(front);
  new THREE.TextureLoader().load("assets/tidning/kvallsposten-1986-12-25-sida-1.jpg", (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    front.material.map = tex;
    front.material.needsUpdate = true;
  });
  return g;
}

function paperStack(color, n) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.006, 0.2),
      new THREE.MeshLambertMaterial({ color })
    );
    p.position.y = i * 0.007;
    p.rotation.y = (i - n / 2) * 0.025;
    g.add(p);
  }
  return g;
}

function notebookMesh() {
  const g = new THREE.Group();
  g.add(roundedMesh(0.17, 0.028, 0.23, 0.006, new THREE.MeshLambertMaterial({ color: 0x31425c })));
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.03, 0.23),
    new THREE.MeshLambertMaterial({ color: 0xc4a35a })
  );
  band.position.x = -0.06;
  g.add(band);
  return g;
}

function phoneMesh() {
  const g = new THREE.Group();
  const bakelite = new THREE.MeshLambertMaterial({ color: 0x1a1612 });
  const base = roundedMesh(0.16, 0.055, 0.13, 0.012, bakelite);
  const dial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.038, 0.012, 14),
    new THREE.MeshLambertMaterial({ color: 0xd8d0c0 })
  );
  dial.position.set(0.01, 0.032, 0.01);
  const hand = roundedMesh(0.15, 0.028, 0.038, 0.01, bakelite);
  hand.position.set(0, 0.05, -0.01);
  const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), bakelite);
  ear.position.set(-0.055, 0.055, -0.01);
  const mouth = ear.clone();
  mouth.position.x = 0.055;
  g.add(base, dial, hand, ear, mouth);
  return g;
}

function drapedCloth(width, height, segsX, segsY, mat, amp, freq) {
  const geo = new THREE.PlaneGeometry(width, height, segsX, segsY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = (y + height / 2) / height;
    const hang = 1 - v;
    const fold = Math.sin(x * freq) * amp * (0.4 + hang * 0.8);
    const ripple = Math.sin(x * freq * 0.45 + y * 3.2) * amp * 0.35;
    pos.setZ(i, fold + ripple);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeGarment(color, height) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).offsetHSL(0, -0.05, 0.04),
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  return makeFlightSuit(mat, height);
}

function callsignTexture() {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#1a1c18";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Frost", w / 2, h / 2 + 1);
  });
}

function makeHelmet() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xf2f1ea, roughness: 0.38, metalness: 0.04 });
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x1c3a28, roughness: 0.72 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c1a, roughness: 0.55 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), shellMat);
  shell.scale.set(1, 0.92, 1.05);
  const cover = new THREE.Mesh(
    new THREE.SphereGeometry(0.126, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    coverMat
  );
  cover.scale.set(1.03, 0.82, 1.12);
  cover.position.set(0, 0.01, 0.01);
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI, 0.15, Math.PI * 0.38),
    new THREE.MeshStandardMaterial({ color: 0x1a1e1c, roughness: 0.18, metalness: 0.35 })
  );
  visor.position.set(0, 0.01, 0.03);
  visor.rotation.y = Math.PI;
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.003, 5, 20, Math.PI), coverMat);
  seam.rotation.y = Math.PI / 2;
  seam.position.y = 0.02;
  const ear = (side) => {
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 8, 14), dark);
    cup.rotation.y = Math.PI / 2;
    cup.position.set(side * 0.105, -0.035, 0.005);
    const pad = new THREE.Mesh(
      new THREE.TorusGeometry(0.026, 0.01, 8, 14),
      new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 })
    );
    pad.rotation.y = Math.PI / 2;
    pad.position.set(side * 0.1, -0.035, 0.005);
    g.add(cup, pad);
  };
  ear(-1);
  ear(1);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.006, 6, 16, Math.PI * 1.15), dark);
  strap.rotation.x = Math.PI / 2;
  strap.rotation.z = 0.3;
  strap.position.set(0.01, -0.09, 0.02);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.01), dark);
  buckle.position.set(0.02, -0.1, 0.07);
  const name = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.034),
    new THREE.MeshBasicMaterial({ map: callsignTexture(), transparent: true })
  );
  name.position.set(-0.04, -0.015, 0.128);
  name.rotation.y = -0.35;
  g.add(shell, cover, visor, seam, strap, buckle, name);
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function hangingCloth(color, h, w) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, 0.07),
    new THREE.MeshLambertMaterial({ color })
  );
  return mesh;
}

function thickCloth(width, height, depth, segsX, segsY, mat, amp) {
  const geo = new THREE.BoxGeometry(width, height, depth, segsX, segsY, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const v = (y + height / 2) / height;
    const hang = 1 - v;
    const fold = Math.sin(x * 22) * amp * (0.45 + hang) + Math.sin(x * 8 + y * 6) * amp * 0.55;
    const side = Math.sign(z || 1);
    pos.setZ(i, z + side * Math.abs(fold) + hang * 0.012);
    pos.setX(i, x * (0.86 + v * 0.14));
    pos.setY(i, y - hang * hang * 0.012);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function hangingSleeve(mat, side, length) {
  const geo = new THREE.CylinderGeometry(0.038, 0.05, length, 10, 12, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const fold = Math.sin(y * 28 + side) * 0.006;
    pos.setX(i, pos.getX(i) * 0.72 + fold);
    pos.setZ(i, pos.getZ(i) + Math.sin(y * 16) * 0.005);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(side * 0.2, -length * 0.18, 0.01);
  mesh.rotation.z = side * 0.22;
  mesh.castShadow = true;
  return mesh;
}

function makeFlightSuit(mat, height = 0.92) {
  const g = new THREE.Group();
  const cloth = mat || new THREE.MeshStandardMaterial({
    color: 0x7d8668,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const seam = new THREE.MeshStandardMaterial({ color: 0x3a4030, roughness: 0.85 });
  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.005, 6, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8d8a80, metalness: 0.55, roughness: 0.4 })
  );
  hanger.rotation.z = Math.PI;
  hanger.position.y = height * 0.52;

  const bodyH = height * 0.58;
  const body = thickCloth(0.34, bodyH, 0.11, 14, 16, cloth, 0.012);
  body.position.y = height * 0.06;
  const shoulders = thickCloth(0.4, 0.08, 0.12, 10, 3, cloth, 0.006);
  shoulders.position.y = height * 0.34;
  const collar = thickCloth(0.14, 0.05, 0.08, 8, 2, cloth, 0.004);
  collar.position.set(0, height * 0.4, 0.015);
  collar.rotation.x = -0.35;
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, bodyH * 0.7, 0.01), seam);
  zip.position.set(0, height * 0.06, 0.058);
  const pocket = thickCloth(0.08, 0.07, 0.016, 4, 3, cloth, 0.003);
  pocket.position.set(-0.08, height * 0.1, 0.06);

  g.add(hanger, body, shoulders, hangingSleeve(cloth, -1, height * 0.48), hangingSleeve(cloth, 1, height * 0.48), collar, zip, pocket);
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function patchTexture(kind) {
  return canvasTex(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    if (kind === "flyg") {
      ctx.fillStyle = "#1d4f8a";
      ctx.beginPath();
      ctx.arc(32, 32, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d4b15a";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#e6d7a2";
      ctx.beginPath();
      ctx.moveTo(32, 14);
      ctx.lineTo(40, 34);
      ctx.lineTo(32, 30);
      ctx.lineTo(24, 34);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = "#c4a035";
      ctx.fillRect(8, 18, 48, 28);
      ctx.fillStyle = "#2a2418";
      ctx.fillRect(14, 24, 36, 6);
      ctx.fillRect(14, 34, 24, 6);
    }
  });
}

function makeFlightSuitM87(baseMat) {
  const g = new THREE.Group();
  const cloth = baseMat.clone();
  cloth.color = new THREE.Color(0xe4e8cc);
  const canvas = cloth.clone();
  canvas.color = new THREE.Color(0x7d8a62);
  const leather = new THREE.MeshStandardMaterial({ color: 0x6a4328, roughness: 0.62 });
  const zipMat = new THREE.MeshStandardMaterial({ color: 0xb7b3a6, metalness: 0.65, roughness: 0.32 });
  const velcro = new THREE.MeshStandardMaterial({ color: 0x4e5a3c, roughness: 0.9 });

  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.005, 6, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xcfc6a4, roughness: 0.55 })
  );
  hanger.rotation.z = Math.PI;
  hanger.position.y = 0.58;

  const torso = thickCloth(0.3, 0.44, 0.14, 16, 16, cloth, 0.016);
  torso.position.y = 0.22;
  const chestPocket = thickCloth(0.08, 0.09, 0.016, 4, 4, cloth, 0.003);
  chestPocket.position.set(0.08, 0.28, 0.072);
  const shoulders = thickCloth(0.4, 0.08, 0.13, 10, 3, cloth, 0.006);
  shoulders.position.y = 0.42;
  const collar = thickCloth(0.13, 0.06, 0.07, 8, 2, cloth, 0.004);
  collar.position.set(0, 0.48, 0.01);
  collar.rotation.x = -0.4;

  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.4, 0.01), zipMat);
  zip.position.set(0, 0.22, 0.064);
  const chest = thickCloth(0.09, 0.07, 0.014, 4, 3, cloth, 0.003);
  chest.position.set(-0.08, 0.3, 0.064);

  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.13), cloth);
  waist.position.y = 0.02;
  for (const x of [-0.12, 0.12]) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.028, 0.02), velcro);
    tab.position.set(x, 0.02, 0.07);
    g.add(tab);
  }

  const leg = (side) => {
    const mesh = thickCloth(0.13, 0.62, 0.1, 8, 16, cloth, 0.01);
    mesh.position.set(side * 0.075, -0.32, 0);
    return mesh;
  };
  const knee = (side) => {
    const pad = thickCloth(0.11, 0.16, 0.03, 6, 6, canvas, 0.004);
    pad.position.set(side * 0.075, -0.28, 0.055);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.012), leather);
    plate.position.set(side * 0.075, -0.3, 0.074);
    const shin = thickCloth(0.1, 0.1, 0.025, 5, 4, canvas, 0.003);
    shin.position.set(side * 0.075, -0.52, 0.05);
    return [pad, plate, shin];
  };
  const innerZip = (side) => {
    const zipLine = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.28, 0.008), zipMat);
    zipLine.position.set(side * 0.02, -0.28, 0.02);
    return zipLine;
  };

  const sleeve = (side) => {
    const arm = hangingSleeve(cloth, side, 0.4);
    arm.position.set(side * 0.2, 0.16, 0.01);
    const pocket = thickCloth(0.05, 0.1, 0.02, 3, 4, cloth, 0.003);
    pocket.position.set(side * 0.24, 0.12, 0.03);
    const pocketZip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.08, 0.006), zipMat);
    pocketZip.position.set(side * 0.24, 0.12, 0.042);
    return [arm, pocket, pocketZip];
  };

  const flyg = new THREE.Mesh(
    new THREE.CircleGeometry(0.028, 16),
    new THREE.MeshStandardMaterial({ map: patchTexture("flyg"), roughness: 0.8 })
  );
  flyg.position.set(-0.22, 0.36, 0.04);
  flyg.rotation.y = -0.7;
  const unit = new THREE.Mesh(
    new THREE.PlaneGeometry(0.045, 0.03),
    new THREE.MeshStandardMaterial({ map: patchTexture("forband"), roughness: 0.8 })
  );
  unit.position.set(0.16, 0.44, 0.05);
  unit.rotation.y = 0.4;

  g.add(hanger, torso, shoulders, collar, zip, chest, chestPocket, waist, leg(-1), leg(1), innerZip(-1), innerZip(1), flyg, unit);
  for (const side of [-1, 1]) g.add(...knee(side), ...sleeve(side));
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function makeIsolerdraktM87(baseMat) {
  const g = new THREE.Group();
  const cloth = baseMat.clone();
  cloth.color = new THREE.Color(0xd5dbb4);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x2c3328, roughness: 0.45 });
  const zipMat = new THREE.MeshStandardMaterial({ color: 0x1c1e1a, metalness: 0.35, roughness: 0.4 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x4a5538, roughness: 0.7 });

  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.005, 6, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xcfc6a4, roughness: 0.55 })
  );
  hanger.rotation.z = Math.PI;
  hanger.position.y = 0.6;

  const torso = thickCloth(0.34, 0.44, 0.14, 14, 14, cloth, 0.013);
  torso.position.y = 0.22;
  const shoulders = thickCloth(0.42, 0.09, 0.15, 10, 3, cloth, 0.006);
  shoulders.position.y = 0.43;
  const neck = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 16), rubber);
  neck.rotation.x = Math.PI / 2;
  neck.position.y = 0.5;
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.28, 0.012), zipMat);
  zip.position.set(0, 0.28, 0.074);

  const sleeve = (side) => {
    const arm = hangingSleeve(cloth, side, 0.4);
    arm.position.set(side * 0.21, 0.16, 0.01);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 10), rubber);
    cuff.position.set(side * 0.22, -0.06, 0.01);
    cuff.rotation.z = side * 0.22;
    return [arm, cuff];
  };

  const leg = (side) => {
    const mesh = thickCloth(0.14, 0.5, 0.11, 8, 14, cloth, 0.011);
    mesh.position.set(side * 0.08, -0.28, 0);
    const pocket = thickCloth(0.1, 0.12, 0.03, 5, 5, cloth, 0.004);
    pocket.position.set(side * 0.08, -0.16, 0.06);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.16, 10), bootMat);
    boot.position.set(side * 0.08, -0.58, 0.01);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.16), bootMat);
    sole.position.set(side * 0.08, -0.67, 0.03);
    return [mesh, pocket, boot, sole];
  };

  const emblem = new THREE.Mesh(
    new THREE.CircleGeometry(0.03, 16),
    new THREE.MeshStandardMaterial({ map: patchTexture("flyg"), roughness: 0.8 })
  );
  emblem.position.set(-0.23, 0.36, 0.045);
  emblem.rotation.y = -0.65;

  g.add(hanger, torso, shoulders, neck, zip, emblem);
  for (const side of [-1, 1]) g.add(...sleeve(side), ...leg(side));
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function makeFieldJacket(mat) {
  const g = new THREE.Group();
  const cloth = mat.clone();
  cloth.color = new THREE.Color(0xb7be90);
  const pocketMat = cloth.clone();
  pocketMat.color = new THREE.Color(0x8f986c);
  const back = thickCloth(0.36, 0.52, 0.1, 14, 16, cloth, 0.014);
  back.position.y = -0.08;
  const shoulders = thickCloth(0.42, 0.09, 0.12, 10, 3, cloth, 0.006);
  shoulders.position.y = 0.16;
  const collar = thickCloth(0.16, 0.07, 0.05, 8, 2, cloth, 0.004);
  collar.position.set(0, 0.22, -0.02);
  collar.rotation.x = 0.55;
  const hem = thickCloth(0.34, 0.04, 0.11, 10, 2, cloth, 0.005);
  hem.position.y = -0.34;
  const sleeveL = hangingSleeve(cloth, -1, 0.42);
  const sleeveR = hangingSleeve(cloth, 1, 0.42);
  sleeveL.position.y = -0.02;
  sleeveR.position.y = -0.02;
  const pocketL = thickCloth(0.12, 0.13, 0.024, 4, 4, pocketMat, 0.003);
  pocketL.position.set(-0.09, -0.16, 0.062);
  const pocketR = pocketL.clone();
  pocketR.position.x = 0.09;
  const zip = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.42, 0.01),
    new THREE.MeshStandardMaterial({ color: 0x2a2e28, roughness: 0.45 })
  );
  zip.position.set(0, -0.06, 0.055);
  const chestL = thickCloth(0.11, 0.09, 0.02, 4, 3, pocketMat, 0.003);
  chestL.position.set(-0.08, 0.02, 0.064);
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.018, 0.04), pocketMat);
  strapL.position.set(-0.12, 0.16, 0.02);
  const strapR = strapL.clone();
  strapR.position.x = 0.12;
  const chestR = chestL.clone();
  chestR.position.x = 0.08;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.12), cloth);
  belt.position.set(0, -0.08, 0.01);
  const buttonMat = new THREE.MeshStandardMaterial({ color: 0x3a3d34, roughness: 0.5 });
  for (const y of [0.08, -0.02, -0.14]) {
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 8), buttonMat);
    button.rotation.x = Math.PI / 2;
    button.position.set(0.03, y, 0.06);
    g.add(button);
  }
  g.add(back, shoulders, collar, hem, sleeveL, sleeveR, pocketL, pocketR, zip, chestL, chestR, belt, strapL, strapR);
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function makeViggen() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x243038 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.78, 7), mat);
  body.rotation.z = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.78), mat);
  wing.position.set(-0.06, -0.01, 0);
  const canard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.3), mat);
  canard.position.set(0.2, 0.015, 0);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.012), mat);
  fin.position.set(-0.24, 0.12, 0);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), mat);
  intake.position.set(0.02, -0.02, 0);
  g.add(body, wing, canard, fin, intake);
  return g;
}

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 2;
  return tex;
}

function linoleumTexture() {
  const tex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#8d7656";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const n = 100 + Math.random() * 70;
      ctx.fillStyle = `rgba(${n},${n - 16},${n - 38},${0.18 + Math.random() * 0.25})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    ctx.strokeStyle = "rgba(70,54,36,0.18)";
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, true);
  tex.repeat.set(7, 5);
  return tex;
}

function wallTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#e2dcc0";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(120,128,88,${Math.random() * 0.07})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  }, true);
}

function woodTexture() {
  const tex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#8a6840";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = `rgba(62,38,18,${0.06 + Math.random() * 0.12})`;
      ctx.fillRect(0, y, w, 1);
    }
  }, true);
  tex.repeat.set(2, 2);
  return tex;
}

function metalTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#8b9086";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = 110 + Math.random() * 55;
      ctx.fillStyle = `rgba(${v},${v + 3},${v - 6},0.28)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, true);
}

function blanketTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#6b4a32";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#543824";
    for (let y = 6; y < h; y += 10) ctx.fillRect(0, y, w, 2);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(90,60,36,${0.08 + Math.random() * 0.16})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, true);
}

function checkTexture() {
  const tex = canvasTex(128, 128, (ctx, w, h) => {
    const cell = 16;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const on = ((x / cell) + (y / cell)) % 2 === 0;
        ctx.fillStyle = on ? "#d7e2ee" : "#3d6ea8";
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    for (let i = 0; i < w; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  }, true);
  tex.repeat.set(1.4, 2.6);
  return tex;
}

function concreteTexture() {
  const tex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#8d8a82";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const n = 110 + Math.random() * 50;
      ctx.fillStyle = `rgba(${n},${n - 2},${n - 8},${0.12 + Math.random() * 0.2})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    ctx.strokeStyle = "rgba(60,56,50,0.18)";
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.random() * w, Math.random() * h);
      ctx.lineTo(Math.random() * w, Math.random() * h);
      ctx.stroke();
    }
  }, true);
  tex.repeat.set(6, 4);
  return tex;
}

function scratchedMetalTexture() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#c5c8c2";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(90,94,88,${0.08 + Math.random() * 0.2})`;
      ctx.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 40, y + Math.random() * 18);
      ctx.stroke();
    }
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(70,68,60,${0.05 + Math.random() * 0.1})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 20, 2);
    }
  }, true);
}

function flightClothTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#c5cba8";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      const n = 110 + Math.random() * 36;
      ctx.fillStyle = `rgba(${n},${n + 8},${n - 12},0.22)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, true);
}

function corkTexture() {
  return canvasTex(128, 96, (ctx, w, h) => {
    ctx.fillStyle = "#b08958";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(90,60,30,${0.08 + Math.random() * 0.18})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 2);
    }
  });
}

function rugTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#6a5340";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#8a6a4a";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = "rgba(40,28,18,0.35)";
    for (let y = 16; y < h - 16; y += 6) {
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(w - 14, y);
      ctx.stroke();
    }
  });
}

function curtainTexture() {
  return canvasTex(64, 128, (ctx, w, h) => {
    ctx.fillStyle = "#cfc3a4";
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? "rgba(90,78,52,0.18)" : "rgba(255,250,235,0.16)";
      ctx.fillRect(x, 0, 4, h);
    }
  }, true);
}

function frostTexture() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(198,216,226,0.12)";
    ctx.fillRect(0, 0, w, h);
    const frost = ctx.createRadialGradient(0, 0, 10, 0, 0, 120);
    frost.addColorStop(0, "rgba(236,244,250,0.72)");
    frost.addColorStop(1, "rgba(236,244,250,0)");
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, w, h);
    const frost2 = ctx.createRadialGradient(w, h, 10, w, h, 130);
    frost2.addColorStop(0, "rgba(236,244,250,0.7)");
    frost2.addColorStop(1, "rgba(236,244,250,0)");
    ctx.fillStyle = frost2;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(236,244,248,0.5)";
    for (let i = 0; i < 46; i++) {
      ctx.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 36, y + (Math.random() - 0.5) * 36);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(232,240,246,0.32)";
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, Math.random() * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function duskTexture() {
  return canvasTex(256, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#152238");
    g.addColorStop(0.55, "#3a5270");
    g.addColorStop(1, "#8ea0b0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function calendarTexture() {
  return canvasTex(256, 340, (ctx, w, h) => {
    ctx.fillStyle = "#f4ecd6";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1b3f78";
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = "#f4ecd6";
    ctx.font = "bold 30px sans-serif";
    ctx.fillText("SAAB", 16, 38);
    ctx.fillStyle = "#1c1914";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("JANUARI 1987", 16, 90);
    ctx.font = "15px sans-serif";
    ["M", "T", "O", "T", "F", "L", "S"].forEach((d, i) => ctx.fillText(d, 18 + i * 32, 122));
    let day = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 7; col++) {
        const idx = row * 7 + col;
        if (idx < 3 || day > 31) continue;
        const x = 18 + col * 32;
        const y = 152 + row * 32;
        if (day === 1) {
          ctx.fillStyle = "#9e1b1b";
          ctx.fillRect(x - 6, y - 18, 26, 24);
          ctx.fillStyle = "#fff";
        } else ctx.fillStyle = "#1c1914";
        ctx.fillText(String(day), x, y);
        day++;
      }
    }
  });
}

function slipTexture(lage) {
  return canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#f4e7b0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1c1914";
    ctx.font = "16px Courier New";
    ctx.fillText("LÄGESBILD", 12, 28);
    ctx.fillText(lage?.spelvarldsdatum || "1987-01-01", 12, 56);
    ctx.font = "13px Courier New";
    wrapText(ctx, lage?.beredskapsniva || "", 12, 82, 230, 16);
  });
}

function labelTexture(text, color) {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(243,234,210,0.94)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.font = text === "ORDER" ? "bold 36px Courier New" : "bold 22px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, 40);
  });
}

function wrapText(ctx, text, x, y, max, lh) {
  const words = String(text).split(" ");
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max) {
      ctx.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}
