import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { EffectComposer } from "./vendor/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/postprocessing/RenderPass.js";
import { SSAOPass } from "./vendor/postprocessing/SSAOPass.js";
import { OutputPass } from "./vendor/postprocessing/OutputPass.js";

const DOOR_OPEN = -1.88;

const FOCUS = {
  room: { pos: [-0.15, 1.5, 2.35], target: [-0.15, 1.08, -0.45] },
  desk: { pos: [-0.95, 1.32, 1.05], target: [-2.05, 0.86, 0.12] },
  map: { pos: [0.42, 1.48, -0.22], target: [0.45, 0.92, -1.58] },
  locker: { pos: [1.45, 1.38, 1.2], target: [2.7, 1.1, 0.05] },
  lockerOpen: { pos: [2.57, 1.26, 1.0], target: [2.76, 1.23, 0.41] },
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.2 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10151c);
    this.scene.fog = new THREE.Fog(0x10151c, 9, 18);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 40);
    this.camera.position.set(...FOCUS.room.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(...FOCUS.room.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.65;
    this.controls.maxDistance = 4.3;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.32;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = this.mobile ? 0.7 : 0.55;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    this.build();
    this.bind();
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  build() {
    this.scene.add(new THREE.AmbientLight(0xffe2c4, 0.26));
    this.scene.add(new THREE.HemisphereLight(0x8eabc8, 0x3a3028, 0.4));

    const fluoro = new THREE.PointLight(0xd5e4f2, 0.38, 7, 1.6);
    fluoro.position.set(-0.1, 2.36, 0.05);
    fluoro.castShadow = !this.mobile;
    fluoro.shadow.mapSize.set(512, 512);
    fluoro.shadow.bias = -0.002;
    this.scene.add(fluoro);

    this.lamp = new THREE.SpotLight(0xffb15a, 8.5, 4.6, 0.58, 0.42, 1.05);
    this.lamp.position.set(-2.38, 1.22, 0.4);
    this.lamp.target.position.set(-2.02, 0.78, 0.1);
    this.lamp.castShadow = true;
    const shadowSize = this.mobile ? 512 : 1024;
    this.lamp.shadow.mapSize.set(shadowSize, shadowSize);
    this.lamp.shadow.camera.near = 0.15;
    this.lamp.shadow.camera.far = 5;
    this.lamp.shadow.bias = -0.0012;
    this.lamp.shadow.radius = 4;
    this.scene.add(this.lamp, this.lamp.target);

    const bulb = new THREE.PointLight(0xffc078, 1.4, 2.4, 1.4);
    bulb.position.set(-2.32, 1.12, 0.4);
    this.scene.add(bulb);

    const evening = new THREE.DirectionalLight(0x7ea4d4, 1.15);
    evening.position.set(0.55, 1.9, -4.4);
    evening.castShadow = true;
    evening.shadow.mapSize.set(this.mobile ? 512 : 1024, this.mobile ? 512 : 1024);
    evening.shadow.camera.near = 0.5;
    evening.shadow.camera.far = 12;
    evening.shadow.camera.left = -3.2;
    evening.shadow.camera.right = 3.2;
    evening.shadow.camera.top = 3;
    evening.shadow.camera.bottom = -1.2;
    evening.shadow.bias = -0.0008;
    evening.shadow.radius = 3;
    this.scene.add(evening);

    this.radioGlow = new THREE.PointLight(0xffd27a, 0.35, 0.8, 1.8);
    this.radioGlow.position.set(-1.58, 0.86, 0.46);
    this.scene.add(this.radioGlow);

    this.initMaterials();
    this.addRoom();
    this.addWindowWorld();
    this.addDesk();
    this.addChair();
    this.addMapTable();
    this.addLocker();
    this.addBed();
    this.addWallDetails();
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
    this.scene.add(floor);

    const wallMat = this.wallMat;
    const woodMat = this.woodMat;
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.4),
      new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 2.58;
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
      this.scene.add(wall);
    }

    for (const [w, x, z, ry] of [
      [3.15, -2.025, -2.68, 0],
      [2.15, 2.525, -2.68, 0],
      [5.4, -3.58, 0, Math.PI / 2],
      [5.4, 3.58, 0, -Math.PI / 2],
      [7.2, 0, 2.68, Math.PI],
    ]) {
      const dado = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.86), woodMat);
      dado.position.set(x, 0.43, z);
      dado.rotation.y = ry;
      dado.receiveShadow = true;
      this.scene.add(dado);
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(ry === 0 || ry === Math.PI ? w : 0.04, 0.035, ry === 0 || ry === Math.PI ? 0.04 : w),
        this.woodMat
      );
      rail.position.set(x, 0.88, z);
      this.scene.add(rail);
    }

    const housing = roundedMesh(1.28, 0.07, 0.18, 0.015, new THREE.MeshStandardMaterial({ color: 0xc5c2b6, roughness: 0.45, metalness: 0.2 }));
    housing.position.set(-0.1, 2.5, 0.05);
    this.scene.add(housing);
    for (const z of [-0.035, 0.035]) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 1.12, 8),
        new THREE.MeshBasicMaterial({ color: 0xf3f6e4 })
      );
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.1, 2.46, 0.05 + z);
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

    this.addRadiator();
  }

  addRadiator() {
    const mat = new THREE.MeshLambertMaterial({ color: 0xd8d4c8 });
    const body = roundedMesh(1.15, 0.42, 0.08, 0.012, mat);
    body.position.set(0.55, 0.42, -2.48);
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    for (let i = 0; i < 9; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.1), mat);
      fin.position.set(0.08 + i * 0.12, 0.42, -2.48);
      this.scene.add(fin);
    }
  }

  addDesk() {
    const wood = new THREE.MeshLambertMaterial({ map: woodTexture(), color: 0xd2b48a });
    const top = roundedMesh(1.72, 0.045, 0.78, 0.012, wood);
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

    const drawer = roundedMesh(0.42, 0.1, 0.5, 0.01, wood);
    drawer.position.set(-1.62, 0.64, 0.16);
    this.scene.add(drawer);

    this.makeLamp(-2.52, 0.79, 0.4);
    this.makeTypewriter(-2.28, 0.8, -0.02);
    this.makeRadio(-1.58, 0.82, 0.4);
    this.makeCup(-1.86, 0.8, 0.32);

    this.addClickProp(folderMesh(0x8d9188, "HEMLIG"), [-2.58, 0.81, 0.2], "order", [0.4, 0.1, 0.3]);
    this.addClickProp(folderMesh(0x6a7858, "EFTER"), [-2.16, 0.81, 0.22], "efterflygning", [0.38, 0.1, 0.28]);
    this.addClickProp(envelopeMesh(), [-1.74, 0.8, 0.18], "must", [0.32, 0.08, 0.24]);
    this.addClickProp(paperStack(0xd7c48c, 6), [-2.55, 0.8, -0.12], "tidning", [0.36, 0.12, 0.28]);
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
      order: [-2.42, 0.86, 0.2],
      efterflygning: [-2.0, 0.86, 0.22],
      must: [-1.62, 0.85, 0.18],
      tidning: [-2.4, 0.86, -0.12],
      brev: [-1.96, 0.85, -0.14],
      telefon: [-1.4, 0.98, 0.06],
    };
    for (const [key, pos] of Object.entries(spots)) this.unreadMarks[key].position.set(...pos);
  }

  addChair() {
    const wood = new THREE.MeshLambertMaterial({ map: woodTexture(), color: 0xc4a574 });
    const seat = roundedMesh(0.4, 0.035, 0.38, 0.01, wood);
    seat.position.set(-2.05, 0.46, 0.78);
    seat.castShadow = true;
    this.scene.add(seat);
    const back = roundedMesh(0.4, 0.38, 0.03, 0.01, wood);
    back.position.set(-2.05, 0.68, 0.96);
    back.castShadow = true;
    this.scene.add(back);
    for (const [x, z] of [[-2.2, 0.64], [-1.9, 0.64], [-2.2, 0.92], [-1.9, 0.92]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.44, 6), wood);
      leg.position.set(x, 0.22, z);
      this.scene.add(leg);
    }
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
        color: 0xf0d090,
        emissive: 0xffb45a,
        emissiveIntensity: 0.85,
        roughness: 0.55,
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
    this.scene.add(base, stem, shade, bulb);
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
    const wood = new THREE.MeshLambertMaterial({ map: woodTexture(), color: 0xc8a878 });
    const top = roundedMesh(1.88, 0.05, 1.16, 0.012, wood);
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
    this.locker.position.set(2.78, 0, 0.05);

    const steel = this.metalMat;
    const innerMat = new THREE.MeshLambertMaterial({ color: 0x8d9186 });
    const panels = [
      [0.03, 1.9, 0.5, 0.27, 0.95, 0, steel],
      [0.5, 1.9, 0.03, 0.02, 0.95, -0.235, steel],
      [0.5, 1.9, 0.03, 0.02, 0.95, 0.235, steel],
      [0.54, 0.03, 0.5, 0.02, 1.9, 0, steel],
      [0.54, 0.03, 0.5, 0.02, 0.015, 0, steel],
      [0.02, 1.78, 0.44, 0.24, 0.95, 0, innerMat],
    ];
    for (const [w, h, d, x, y, z, mat] of panels) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      panel.position.set(x, y, z);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.locker.add(panel);
    }

    for (let i = 0; i < 4; i++) {
      const vent = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.012, 0.08),
        new THREE.MeshLambertMaterial({ color: 0x4a4e48 })
      );
      vent.position.set(-0.24, 1.78, -0.12 + i * 0.08);
      this.locker.add(vent);
    }

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.44), steel);
    shelf.position.set(0.02, 1.58, 0);
    this.locker.add(shelf);
    const shoe = shelf.clone();
    shoe.position.y = 0.16;
    this.locker.add(shoe);

    const uniform = makeGarment(0x3d4a34, 0.72);
    uniform.position.set(0.0, 1.18, -0.09);
    uniform.rotation.y = Math.PI / 2;
    this.locker.add(uniform);
    const gsuit = makeGarment(0x6a6848, 0.66);
    gsuit.position.set(0.0, 1.14, 0.1);
    gsuit.rotation.y = Math.PI / 2;
    this.locker.add(gsuit);

    const helmet = makeHelmet();
    helmet.position.set(0.02, 1.64, 0.02);
    this.locker.add(helmet);

    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-0.25, 0.95, 0.25);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.88, 0.48), steel);
    door.position.set(0, 0, -0.25);
    door.castShadow = true;
    this.doorPivot.add(door);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.11, 0.025),
      new THREE.MeshLambertMaterial({ color: 0x2c2c2c })
    );
    handle.position.set(-0.03, 0.02, -0.44);
    this.doorPivot.add(handle);

    this.photoGroup = new THREE.Group();
    this.photoGroup.position.set(0.028, 0.28, -0.25);
    this.doorPivot.add(this.photoGroup);
    this.locker.add(this.doorPivot);

    const innerLight = new THREE.PointLight(0xffe0b0, 0.55, 1.8, 1.6);
    innerLight.position.set(0.05, 1.35, 0.05);
    this.locker.add(innerLight);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 2.0, 0.7),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(0.02, 0.98, 0);
    hit.userData.action = "locker";
    this.locker.add(hit);
    this.clickables.push(hit);

    this.scene.add(this.locker);
    this.loadDoorPhoto();
  }

  loadDoorPhoto() {
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.46),
      new THREE.MeshLambertMaterial({ color: 0xe8e0d0, side: THREE.DoubleSide })
    );
    paper.rotation.y = -Math.PI / 2;
    this.photoGroup.add(paper);

    const placePhoto = (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      // Kameran ser planets baksida. Spegla U så texten står rättvänd.
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      tex.offset.x = 1;
        const photo = new THREE.Mesh(
          new THREE.PlaneGeometry(0.24, 0.42),
          new THREE.MeshBasicMaterial({
            map: tex,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -4,
          })
        );
      photo.rotation.y = -Math.PI / 2;
      photo.position.x = 0.003;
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
      tape.rotation.y = -Math.PI / 2;
      tape.rotation.z = rot;
      this.photoGroup.add(tape);
    }
  }

  addBed() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x5c5850, roughness: 0.45, metalness: 0.35 });
    const frame = roundedMesh(0.86, 0.08, 1.92, 0.015, metal);
    frame.position.set(-3.05, 0.28, -1.15);
    frame.castShadow = true;
    this.scene.add(frame);
    for (const [x, z] of [[-3.4, -2.02], [-2.7, -2.02], [-3.4, -0.28], [-2.7, -0.28]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), metal);
      leg.position.set(x, 0.13, z);
      this.scene.add(leg);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.42, 0.04), metal);
    head.position.set(-3.05, 0.48, -2.08);
    this.scene.add(head);

    const mattress = roundedMesh(0.78, 0.1, 1.82, 0.02, new THREE.MeshStandardMaterial({ color: 0x8d8678, roughness: 0.9 }));
    mattress.position.set(-3.05, 0.37, -1.15);
    mattress.receiveShadow = true;
    this.scene.add(mattress);

    const blanket = roundedMesh(0.74, 0.05, 1.45, 0.015, this.clothMat);
    blanket.position.set(-3.05, 0.45, -1.02);
    blanket.castShadow = true;
    this.scene.add(blanket);

    const fold = roundedMesh(0.7, 0.045, 0.38, 0.012, this.clothMat);
    fold.position.set(-3.05, 0.49, -0.48);
    this.scene.add(fold);

    const pillow = roundedMesh(0.42, 0.08, 0.28, 0.03, new THREE.MeshStandardMaterial({ color: 0xe7e0d4, roughness: 0.85 }));
    pillow.position.set(-3.05, 0.46, -1.88);
    pillow.castShadow = true;
    this.scene.add(pillow);
  }

  addWallDetails() {
    const cal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.48),
      new THREE.MeshLambertMaterial({ map: calendarTexture() })
    );
    cal.position.set(-1.2, 1.68, -2.68);
    this.scene.add(cal);

    const hook = new THREE.Mesh(
      new THREE.TorusGeometry(0.025, 0.006, 6, 10, Math.PI),
      new THREE.MeshLambertMaterial({ color: 0x555555 })
    );
    hook.position.set(1.85, 1.72, -2.64);
    hook.rotation.x = Math.PI / 2;
    this.scene.add(hook);

    const suit = makeFlightSuit();
    suit.position.set(1.72, 1.08, -2.42);
    suit.rotation.y = 0.35;
    suit.scale.setScalar(1.15);
    const suitLight = new THREE.PointLight(0xffe2b8, 0.7, 1.6, 1.5);
    suitLight.position.set(1.45, 1.35, -2.15);
    this.scene.add(suitLight);
    suit.castShadow = true;
    this.scene.add(suit);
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
    this.scene.add(mesh);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(...hitSize),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(pos[0], pos[1] + 0.03, pos[2]);
    hit.userData.action = action;
    this.scene.add(hit);
    this.clickables.push(mesh, hit);
  }

  initMaterials() {
    this.floorMat = new THREE.MeshStandardMaterial({
      map: linoleumTexture(),
      roughness: 0.72,
      metalness: 0.02,
    });
    this.wallMat = new THREE.MeshStandardMaterial({
      map: wallTexture(),
      color: 0xe7e1c8,
      roughness: 0.88,
      metalness: 0,
    });
    this.woodMat = new THREE.MeshStandardMaterial({
      map: woodTexture(),
      color: 0xc4a070,
      roughness: 0.58,
      metalness: 0.02,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      map: metalTexture(),
      color: 0xb7bdb2,
      roughness: 0.48,
      metalness: 0.42,
    });
    this.clothMat = new THREE.MeshStandardMaterial({
      map: blanketTexture(),
      color: 0x8a9478,
      roughness: 0.92,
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
      ssao.kernelRadius = 0.18;
      ssao.minDistance = 0.002;
      ssao.maxDistance = 0.12;
      composer.addPass(ssao);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.ssao = ssao;
    } catch (err) {
      console.warn("SSAO kunde inte startas", err);
      this.composer = null;
    }
  }

  loadPbr() {
    const loader = new THREE.TextureLoader();
    const apply = (url, repeat, onLoad) => {
      loader.load(url, (tex) => {
        tex.colorSpace = url.includes("normal") || url.includes("rough") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.anisotropy = this.mobile ? 1 : 4;
        onLoad(tex);
      });
    };
    apply("assets/textures/pbr/linoleum.jpg", 5, (tex) => {
      this.floorMat.map = tex;
      this.floorMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/vagg.jpg", 3, (tex) => {
      this.wallMat.map = tex;
      this.wallMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/vagg-normal.jpg", 3, (tex) => {
      this.wallMat.normalMap = tex;
      this.wallMat.normalScale = new THREE.Vector2(0.35, 0.35);
      this.wallMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/tra.jpg", 2, (tex) => {
      this.woodMat.map = tex;
      this.woodMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/tra-normal.jpg", 2, (tex) => {
      this.woodMat.normalMap = tex;
      this.woodMat.needsUpdate = true;
    });
    apply("assets/textures/pbr/tyg.jpg", 2, (tex) => {
      this.clothMat.map = tex;
      this.clothMat.needsUpdate = true;
    });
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

    const outlet = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.015), plastic);
    outlet.position.set(-3.57, 0.32, 0.7);
    this.scene.add(outlet);
    const outlet2 = outlet.clone();
    outlet2.position.set(1.7, 0.32, -2.66);
    this.scene.add(outlet2);

    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.02), plastic);
    sw.position.set(-3.57, 1.25, 1.6);
    this.scene.add(sw);

    const bin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.11, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0x4a5248, roughness: 0.7 })
    );
    bin.position.set(-1.15, 0.14, 0.85);
    bin.castShadow = true;
    this.scene.add(bin);

    const ash = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.04, 0.025, 10),
      new THREE.MeshStandardMaterial({ color: 0x6a3a28, roughness: 0.45 })
    );
    ash.position.set(-1.95, 0.8, 0.38);
    this.scene.add(ash);

    for (let i = 0; i < 3; i++) {
      const paper = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.002, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.9 })
      );
      paper.position.set(-2.35 + i * 0.05, 0.792 + i * 0.003, 0.02);
      paper.rotation.y = -0.2 + i * 0.15;
      this.scene.add(paper);
    }

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.05, 0.05),
      this.woodMat || new THREE.MeshStandardMaterial({ color: 0x8a6840, roughness: 0.6 })
    );
    door.position.set(-2.3, 1.05, 2.66);
    door.castShadow = true;
    this.scene.add(door);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.03), dark);
    handle.position.set(-1.98, 1.02, 2.62);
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
    this.canvas.addEventListener("pointerdown", (ev) => {
      this.down = { x: ev.clientX, y: ev.clientY, t: Date.now() };
    });
    this.canvas.addEventListener("pointerup", (ev) => {
      if (!this.down) return;
      const dx = ev.clientX - this.down.x;
      const dy = ev.clientY - this.down.y;
      const dt = Date.now() - this.down.t;
      this.down = null;
      if (Math.hypot(dx, dy) > 10 || dt > 700) return;
      this.pick(ev);
    });
  }

  pick(ev) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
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
    this.anim = {
      t: 0,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...view.pos),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...view.target),
    };
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.ssao?.setSize(w, h);
  }

  tick() {
    const dt = this.clock.getDelta();
    if (this.anim) {
      this.anim.t = Math.min(1, this.anim.t + dt * 1.5);
      const k = 1 - Math.pow(1 - this.anim.t, 3);
      this.camera.position.lerpVectors(this.anim.fromPos, this.anim.toPos, k);
      this.controls.target.lerpVectors(this.anim.fromTarget, this.anim.toTarget, k);
      if (this.anim.t >= 1) this.anim = null;
    }
    const doorTarget = this.lockerOpen ? DOOR_OPEN : 0;
    if (this.doorPivot) {
      this.doorPivot.rotation.y += (doorTarget - this.doorPivot.rotation.y) * Math.min(1, dt * 6);
    }
    this.controls.update();
    if (this.snow) {
      const pos = this.snow.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 0.012;
        if (y < 0.2) y = 2.4;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  setActive(on) {
    this.canvas.classList.toggle("hidden", !on);
    this.controls.enabled = on;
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
    new THREE.PlaneGeometry(0.14, 0.04),
    new THREE.MeshBasicMaterial({ map: labelTexture(label, label === "HEMLIG" ? "#9e1b1b" : "#243024"), transparent: true })
  );
  stamp.rotation.x = -Math.PI / 2;
  stamp.position.y = 0.016;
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

function makeGarment(color, height) {
  const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).offsetHSL(0, 0, 0.08), roughness: 0.86, metalness: 0.02 });
  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.006, 6, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8a8a82, metalness: 0.6, roughness: 0.35 })
  );
  hanger.rotation.z = Math.PI;
  hanger.position.y = height * 0.52;
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.12), mat);
  shoulders.position.y = height * 0.38;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, height * 0.42, 0.1), mat);
  torso.position.y = height * 0.12;
  const sleeveL = new THREE.Mesh(new THREE.BoxGeometry(0.08, height * 0.38, 0.08), mat);
  sleeveL.position.set(-0.18, height * 0.16, 0.01);
  sleeveL.rotation.z = 0.18;
  const sleeveR = sleeveL.clone();
  sleeveR.position.x = 0.18;
  sleeveR.rotation.z = -0.18;
  const fold = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.11), mat);
  fold.position.y = -height * 0.05;
  g.add(hanger, shoulders, torso, sleeveL, sleeveR, fold);
  g.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return g;
}

function makeHelmet() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshStandardMaterial({ color: 0x6a7264, roughness: 0.4, metalness: 0.15 })
  );
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI, 0, Math.PI * 0.45),
    new THREE.MeshStandardMaterial({ color: 0x1c2420, roughness: 0.2, metalness: 0.3 })
  );
  visor.position.set(0, -0.01, 0.04);
  visor.rotation.x = 0.4;
  g.add(shell, visor);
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

function makeFlightSuit() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x93a06e, roughness: 0.84, metalness: 0.02 });
  const seam = new THREE.MeshStandardMaterial({ color: 0x2f3826, roughness: 0.8 });
  const hanger = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.007, 6, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8d8a80, metalness: 0.55, roughness: 0.4 })
  );
  hanger.rotation.z = Math.PI;
  hanger.position.y = 0.62;
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.12), mat);
  shoulders.position.y = 0.46;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.11), mat);
  torso.position.y = 0.24;
  const sleeveL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.4, 0.09), mat);
  sleeveL.position.set(-0.22, 0.22, 0.01);
  sleeveL.rotation.z = 0.22;
  const sleeveR = sleeveL.clone();
  sleeveR.position.x = 0.22;
  sleeveR.rotation.z = -0.22;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.09), mat);
  legL.position.set(-0.08, -0.16, 0);
  const legR = legL.clone();
  legR.position.x = 0.08;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.1), mat);
  collar.position.set(0, 0.52, 0.01);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.34, 0.02), seam);
  zip.position.set(0, 0.26, 0.06);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.02), seam);
  pocket.position.set(-0.08, 0.28, 0.06);
  g.add(hanger, shoulders, torso, sleeveL, sleeveR, legL, legR, collar, zip, pocket);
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
    ctx.fillStyle = "#3f4c38";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2c3628";
    for (let y = 8; y < h; y += 18) ctx.fillRect(0, y, w, 5);
    ctx.strokeStyle = "rgba(180,170,120,0.25)";
    for (let x = 0; x < w; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, true);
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
    ctx.font = "bold 22px Courier New";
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
