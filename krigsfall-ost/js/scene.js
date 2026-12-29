import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const FOCUS = {
  room: { pos: [0.05, 1.48, 2.15], target: [0.15, 1.2, -0.7] },
  desk: { pos: [-1.15, 1.38, 1.15], target: [-2.05, 0.92, 0.15] },
  map: { pos: [0.55, 1.55, -0.15], target: [0.45, 0.95, -1.55] },
  locker: { pos: [1.05, 1.42, 1.45], target: [2.5, 1.15, -0.15] },
  lockerOpen: { pos: [1.25, 1.4, 1.25], target: [2.15, 1.22, 0.35] },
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
    this.clock = new THREE.Clock();
    this.anim = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.down = null;

    const mobile = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !mobile,
      powerPreference: "low-power",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1014);
    this.scene.fog = new THREE.Fog(0x0c1014, 8, 16);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.08, 40);
    this.camera.position.set(...FOCUS.room.pos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(...FOCUS.room.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.7;
    this.controls.maxDistance = 4.2;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.35;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = mobile ? 0.7 : 0.55;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    this.build();
    this.bind();
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  build() {
    this.scene.add(new THREE.AmbientLight(0xffe6c4, 0.42));
    this.scene.add(new THREE.HemisphereLight(0xc5d4e4, 0x6a5840, 0.85));
    const fluoro = new THREE.PointLight(0xe7f0d4, 1.35, 10, 1.4);
    fluoro.position.set(0, 2.4, 0.15);
    this.scene.add(fluoro);
    const lamp = new THREE.SpotLight(0xffc27a, 3.2, 6, 0.75, 0.4, 1.1);
    lamp.position.set(-2.15, 1.42, 0.35);
    lamp.target.position.set(-2.05, 0.85, 0.05);
    this.scene.add(lamp, lamp.target);
    const moon = new THREE.DirectionalLight(0x9eb6d4, 0.55);
    moon.position.set(0.4, 2.4, -4.5);
    this.scene.add(moon);

    this.addRoom();
    this.addWindowWorld();
    this.addDesk();
    this.addMapTable();
    this.addLocker();
    this.addBed();
    this.addWallDetails();
  }

  addRoom() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.4),
      new THREE.MeshLambertMaterial({ map: linoleumTexture() })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const wallMat = new THREE.MeshLambertMaterial({ map: wallTexture() });
    const woodMat = new THREE.MeshLambertMaterial({ map: woodTexture() });
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.4),
      new THREE.MeshLambertMaterial({ color: 0xd8d2c4 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 2.62;
    this.scene.add(ceil);

    // Bakvägg med fönsteröppning, så skymningen och Viggen syns.
    const backBits = [
      [3.3, 2.62, -1.95, 1.31],
      [2.2, 2.62, 2.5, 1.31],
      [1.7, 0.92, 0.55, 0.46],
      [1.7, 0.42, 0.55, 2.41],
    ];
    for (const [w, h, x, y] of backBits) {
      const piece = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
      piece.position.set(x, y, -2.7);
      this.scene.add(piece);
    }
    const left = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.62), wallMat);
    left.rotation.y = Math.PI / 2;
    left.position.set(-3.6, 1.31, 0);
    this.scene.add(left);
    const right = left.clone();
    right.rotation.y = -Math.PI / 2;
    right.position.x = 3.6;
    this.scene.add(right);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.62), wallMat);
    front.rotation.y = Math.PI;
    front.position.set(0, 1.31, 2.7);
    this.scene.add(front);

    // wooden dado
    for (const [w, x, z, ry] of [
      [3.3, -1.95, -2.68, 0],
      [2.2, 2.5, -2.68, 0],
      [5.4, -3.58, 0, Math.PI / 2],
      [5.4, 3.58, 0, -Math.PI / 2],
    ]) {
      const dado = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.92), woodMat);
      dado.position.set(x, 0.46, z);
      dado.rotation.y = ry;
      this.scene.add(dado);
    }

    const tube = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.05, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xe7f0d2 })
    );
    tube.position.set(0, 2.52, 0.1);
    this.scene.add(tube);
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.06, 0.2),
      new THREE.MeshLambertMaterial({ color: 0x8a8d84 })
    );
    housing.position.set(0, 2.56, 0.1);
    this.scene.add(housing);
  }

  addWindowWorld() {
    const frameMat = new THREE.MeshLambertMaterial({ color: 0xe4ddd0 });
    const frameParts = [
      [1.78, 0.07, 0.08, 0.55, 2.14, -2.64],
      [1.78, 0.07, 0.08, 0.55, 0.96, -2.64],
      [0.07, 1.25, 0.08, -0.3, 1.55, -2.64],
      [0.07, 1.25, 0.08, 1.4, 1.55, -2.64],
      [0.05, 1.12, 0.05, 0.55, 1.55, -2.63],
      [1.58, 0.05, 0.05, 0.55, 1.55, -2.63],
    ];
    for (const [w, h, d, x, y, z] of frameParts) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat);
      bar.position.set(x, y, z);
      this.scene.add(bar);
    }

    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.52, 1.08),
      new THREE.MeshBasicMaterial({
        map: frostTexture(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    glass.position.set(0.55, 1.55, -2.62);
    this.scene.add(glass);

    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 4),
      new THREE.MeshBasicMaterial({ map: duskTexture() })
    );
    sky.position.set(0.4, 1.8, -6.2);
    this.scene.add(sky);

    const snow = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: 0xc5d0d8 })
    );
    snow.rotation.x = -Math.PI / 2;
    snow.position.set(0.4, 0.55, -5.2);
    this.scene.add(snow);

    const viggen = makeViggen();
    viggen.position.set(0.85, 0.78, -4.0);
    viggen.rotation.y = -0.35;
    viggen.scale.setScalar(2.2);
    this.scene.add(viggen);

    const barrack = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.7, 0.8),
      new THREE.MeshLambertMaterial({ color: 0x3a3328 })
    );
    barrack.position.set(-1.3, 0.35, -5.1);
    this.scene.add(barrack);
  }

  addDesk() {
    const wood = new THREE.MeshLambertMaterial({ map: woodTexture(), color: 0xc4a574 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.78), wood);
    top.position.set(-2.15, 0.78, 0.15);
    this.scene.add(top);
    for (const [x, z] of [[-2.85, -0.15], [-1.45, -0.15], [-2.85, 0.45], [-1.45, 0.45]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.76, 0.06), wood);
      leg.position.set(x, 0.38, z);
      this.scene.add(leg);
    }

    this.makeLamp(-2.55, 0.81, 0.38);
    this.makeTypewriter(-2.35, 0.84, -0.05);
    this.makeRadio(-1.62, 0.86, 0.38);
    this.makeCup(-1.85, 0.84, 0.28);

    this.addClickProp(folderMesh(0x8b8f86, "HEMLIG"), [-2.62, 0.86, 0.22], "order", [0.42, 0.12, 0.32]);
    this.addClickProp(folderMesh(0x6d7a58, "EFTER"), [-2.18, 0.86, 0.24], "efterflygning", [0.4, 0.12, 0.3]);
    this.addClickProp(envelopeMesh(), [-1.74, 0.85, 0.2], "must", [0.34, 0.1, 0.26]);
    this.addClickProp(paperStack(0xd8c48a, 6), [-2.58, 0.85, -0.12], "tidning", [0.38, 0.14, 0.3]);
    this.addClickProp(paperStack(0xe7dcc0, 4), [-2.12, 0.85, -0.14], "brev", [0.34, 0.12, 0.26]);
    this.addClickProp(notebookMesh(), [-1.68, 0.85, -0.1], "dagbok", [0.28, 0.1, 0.32]);
    this.addClickProp(phoneMesh(), [-1.52, 0.92, 0.08], "telefon", [0.28, 0.2, 0.24]);
    this.addDeskLabel("ORDER", -2.62, 0.98, 0.22);
    this.addDeskLabel("EFTER FLYGNING", -2.18, 0.98, 0.24);
    this.addDeskLabel("MUST", -1.74, 0.96, 0.2);
    this.addDeskLabel("KVÄLLSPOSTEN", -2.58, 0.98, -0.12);
    this.addDeskLabel("BREV", -2.12, 0.96, -0.14);
    this.addDeskLabel("DAGBOKEN", -1.68, 0.96, -0.1);
    this.addDeskLabel("TELEFON", -1.52, 1.08, 0.08);

    this.unreadMarks = {};
    for (const key of ["order", "efterflygning", "must", "tidning", "brev", "telefon"]) {
      const gem = new THREE.Mesh(
        new THREE.TorusGeometry(0.025, 0.008, 6, 10),
        new THREE.MeshBasicMaterial({ color: 0xc4281c })
      );
      gem.rotation.x = Math.PI / 2;
      this.scene.add(gem);
      this.unreadMarks[key] = gem;
    }
    this.placeUnreadMarks();
  }

  placeUnreadMarks() {
    const spots = {
      order: [-2.42, 0.9, 0.18],
      efterflygning: [-2.02, 0.9, 0.2],
      must: [-1.68, 0.89, 0.16],
      tidning: [-2.38, 0.9, -0.12],
      brev: [-1.95, 0.89, -0.14],
      telefon: [-1.48, 1.02, 0.12],
    };
    for (const [key, pos] of Object.entries(spots)) {
      this.unreadMarks[key].position.set(...pos);
    }
  }

  setUnread(map) {
    for (const [key, mesh] of Object.entries(this.unreadMarks || {})) {
      mesh.visible = !!map[key];
    }
  }

  makeLamp(x, y, z) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 0.03, 10),
      new THREE.MeshLambertMaterial({ color: 0x3a3328 })
    );
    base.position.set(x, y, z);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8),
      new THREE.MeshLambertMaterial({ color: 0x4a4034 })
    );
    stem.position.set(x, y + 0.16, z);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.12, 10, 1, true),
      new THREE.MeshLambertMaterial({ color: 0xc4a15a, side: THREE.DoubleSide })
    );
    shade.position.set(x, y + 0.32, z);
    this.scene.add(base, stem, shade);
  }

  makeTypewriter(x, y, z) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.08, 0.24),
      new THREE.MeshLambertMaterial({ color: 0x3d4450 })
    );
    body.position.set(x, y, z);
    const keys = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.02, 0.12),
      new THREE.MeshLambertMaterial({ color: 0xd9d2c0 })
    );
    keys.position.set(x, y + 0.05, z + 0.03);
    this.scene.add(body, keys);
  }

  makeRadio(x, y, z) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.12, 0.1),
      new THREE.MeshLambertMaterial({ color: 0x6a3b24 })
    );
    body.position.set(x, y, z);
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.035, 12),
      new THREE.MeshBasicMaterial({ color: 0xe6d7a8 })
    );
    dial.position.set(x - 0.04, y, z + 0.051);
    this.scene.add(body, dial);
  }

  makeCup(x, y, z) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.03, 0.07, 10),
      new THREE.MeshLambertMaterial({ color: 0xe8e0d0 })
    );
    cup.position.set(x, y, z);
    this.scene.add(cup);
  }

  addMapTable() {
    const wood = new THREE.MeshLambertMaterial({ map: woodTexture() });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 1.15), wood);
    top.position.set(0.45, 0.78, -1.55);
    this.scene.add(top);
    for (const [x, z] of [[-0.35, -2.0], [1.25, -2.0], [-0.35, -1.1], [1.25, -1.1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.76, 0.07), wood);
      leg.position.set(x, 0.38, z);
      this.scene.add(leg);
    }

    const loader = new THREE.TextureLoader();
    loader.load("assets/textures/karta-ostersjon.jpg", (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const map = new THREE.Mesh(
        new THREE.PlaneGeometry(1.62, 1.02),
        new THREE.MeshLambertMaterial({ map: tex })
      );
      map.rotation.x = -Math.PI / 2;
      map.position.set(0.45, 0.815, -1.55);
      map.userData.action = "map";
      this.scene.add(map);
      this.clickables.push(map);
      this.mapMesh = map;
      this.hooks.onMapReady?.(map);
    });

    const slip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.16),
      new THREE.MeshLambertMaterial({ map: slipTexture(this.hooks.lage) })
    );
    slip.rotation.x = -Math.PI / 2;
    slip.position.set(1.15, 0.818, -1.12);
    this.scene.add(slip);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.2, 1.15),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(0.45, 0.85, -1.55);
    hit.userData.action = "map";
    this.scene.add(hit);
    this.clickables.push(hit);
  }

  setPins(pins, karta) {
    this.pinGroup?.removeFromParent();
    this.pinGroup = new THREE.Group();
    this.pins = [];
    const placed = spreadPins(pins);
    for (const pin of placed) {
      const uv = projectPin(pin.lon, pin.lat, karta);
      const color = pinColor(pin.sida);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.018, 8, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      const x = 0.45 - 0.81 + uv.u * 1.62;
      const z = -1.55 - 0.51 + uv.v * 1.02;
      mesh.position.set(x, 0.84, z);
      mesh.userData.pin = pin;
      mesh.userData.action = "pin";
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 6, 6),
        new THREE.MeshBasicMaterial({ visible: false })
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
    this.locker.position.set(2.55, 0, -0.35);

    const steel = new THREE.MeshLambertMaterial({ map: metalTexture(), color: 0xc5c8be });
    const innerMat = new THREE.MeshLambertMaterial({ color: 0x8b8f84 });
    const panels = [
      [0.62, 1.95, 0.03, 0, 0.98, -0.245, steel],
      [0.03, 1.95, 0.52, -0.295, 0.98, 0, steel],
      [0.03, 1.95, 0.52, 0.295, 0.98, 0, steel],
      [0.62, 0.03, 0.52, 0, 1.94, 0, steel],
      [0.62, 0.03, 0.52, 0, 0.02, 0, steel],
      [0.54, 1.82, 0.02, 0, 0.98, -0.22, innerMat],
    ];
    for (const [w, h, d, x, y, z, mat] of panels) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      panel.position.set(x, y, z);
      this.locker.add(panel);
    }

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.44), steel);
    shelf.position.set(0, 1.62, 0.01);
    this.locker.add(shelf);
    const shoe = shelf.clone();
    shoe.position.y = 0.18;
    this.locker.add(shoe);

    const uniform = hangingCloth(0x3d4a32, 0.7);
    uniform.position.set(-0.1, 1.15, 0.02);
    this.locker.add(uniform);
    const gsuit = hangingCloth(0x6b6a4a, 0.62);
    gsuit.position.set(0.12, 1.12, 0.04);
    this.locker.add(gsuit);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshLambertMaterial({ color: 0x4d5344 })
    );
    helmet.position.set(0, 1.74, 0.02);
    this.locker.add(helmet);

    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(-0.31, 0.98, 0.26);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.95, 0.03), steel);
    door.position.set(0.31, 0, 0);
    this.doorPivot.add(door);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.12, 0.04),
      new THREE.MeshLambertMaterial({ color: 0x2c2c2c })
    );
    handle.position.set(0.54, 0, 0.03);
    this.doorPivot.add(handle);

    this.photoGroup = new THREE.Group();
    this.photoGroup.position.set(0.31, 0.42, -0.025);
    this.doorPivot.add(this.photoGroup);
    this.locker.add(this.doorPivot);
    const innerLight = new THREE.PointLight(0xffe2b0, 0.8, 2.2, 1.4);
    innerLight.position.set(0, 1.4, 0.4);
    this.locker.add(innerLight);

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 2.05, 0.7),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(0, 1.0, 0.1);
    hit.userData.action = "locker";
    this.locker.add(hit);
    this.clickables.push(hit);

    this.scene.add(this.locker);
    this.loadDoorPhoto();
  }

  loadDoorPhoto() {
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.40, 0.62),
      new THREE.MeshLambertMaterial({ color: 0xe7e0d0, side: THREE.DoubleSide })
    );
    paper.rotation.y = Math.PI;
    this.photoGroup.add(paper);

    const loader = new THREE.TextureLoader();
    loader.load(
      "assets/madeleine.jpg",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const photo = new THREE.Mesh(
          new THREE.PlaneGeometry(0.36, 0.58),
          new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
        );
        photo.rotation.y = Math.PI;
        photo.position.z = -0.002;
        this.photoGroup.add(photo);
        this.addTape();
      },
      undefined,
      () => {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 340;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#cfc6b2";
        ctx.fillRect(0, 0, 256, 340);
        ctx.fillStyle = "#4a4336";
        ctx.font = "28px Courier New";
        ctx.textAlign = "center";
        ctx.fillText("foto saknas", 128, 180);
        const tex = new THREE.CanvasTexture(canvas);
        const photo = new THREE.Mesh(
          new THREE.PlaneGeometry(0.36, 0.58),
          new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
        );
        photo.rotation.y = Math.PI;
        photo.position.z = -0.002;
        this.photoGroup.add(photo);
        this.addTape();
      }
    );
  }

  addTape() {
    const tapeMat = new THREE.MeshBasicMaterial({
      color: 0xe6d7a2,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    const spots = [
      [-0.14, 0.24, 0.5],
      [0.14, 0.24, -0.5],
      [-0.14, -0.24, -0.4],
      [0.14, -0.24, 0.45],
    ];
    for (const [x, y, rot] of spots) {
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.025), tapeMat);
      tape.position.set(x, y, -0.004);
      tape.rotation.y = Math.PI;
      tape.rotation.z = rot;
      this.photoGroup.add(tape);
    }
  }

  addBed() {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.28, 0.85),
      new THREE.MeshLambertMaterial({ color: 0x5c5346 })
    );
    frame.position.set(-2.2, 0.22, -1.85);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.1, 0.78),
      new THREE.MeshLambertMaterial({ color: 0xd9d2c2 })
    );
    mattress.position.set(-2.2, 0.4, -1.85);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.05, 0.72),
      new THREE.MeshLambertMaterial({ map: blanketTexture() })
    );
    blanket.position.set(-2.15, 0.47, -1.85);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.08, 0.28),
      new THREE.MeshLambertMaterial({ color: 0xe8e2d4 })
    );
    pillow.position.set(-2.9, 0.48, -1.85);
    this.scene.add(frame, mattress, blanket, pillow);
  }

  addWallDetails() {
    const cal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.5),
      new THREE.MeshLambertMaterial({ map: calendarTexture() })
    );
    cal.position.set(-1.15, 1.7, -2.68);
    this.scene.add(cal);

    const hook = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.08, 6),
      new THREE.MeshLambertMaterial({ color: 0x444444 })
    );
    hook.rotation.x = Math.PI / 2;
    hook.position.set(1.7, 1.7, -2.64);
    this.scene.add(hook);
    const suit = hangingCloth(0x4a5538, 0.95);
    suit.position.set(1.7, 1.15, -2.55);
    this.scene.add(suit);
  }

  addDeskLabel(text, x, y, z) {
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.07),
      new THREE.MeshBasicMaterial({ map: labelTexture(text, "#1c1914"), transparent: true })
    );
    label.position.set(x, y + 0.04, z);
    label.rotation.x = -0.35;
    this.scene.add(label);
  }

  addClickProp(mesh, pos, action, hitSize) {
    mesh.position.set(...pos);
    mesh.userData.action = action;
    this.scene.add(mesh);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(...hitSize),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(pos[0], pos[1] + 0.04, pos[2]);
    hit.userData.action = action;
    this.scene.add(hit);
    this.clickables.push(mesh, hit);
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
    const hits = this.raycaster.intersectObjects(this.clickables, false);
    if (!hits.length) return;
    const obj = hits[0].object;
    if (obj.userData.action === "pin") {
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
  }

  tick() {
    const dt = this.clock.getDelta();
    if (this.anim) {
      this.anim.t = Math.min(1, this.anim.t + dt * 1.6);
      const k = 1 - Math.pow(1 - this.anim.t, 3);
      this.camera.position.lerpVectors(this.anim.fromPos, this.anim.toPos, k);
      this.controls.target.lerpVectors(this.anim.fromTarget, this.anim.toTarget, k);
      if (this.anim.t >= 1) this.anim = null;
    }
    const doorTarget = this.lockerOpen ? 1.45 : 0;
    if (this.doorPivot) {
      this.doorPivot.rotation.y += (doorTarget - this.doorPivot.rotation.y) * Math.min(1, dt * 6);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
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

function folderMesh(color, label) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.04, 0.28),
    new THREE.MeshLambertMaterial({ color })
  );
  g.add(body);
  const stamp = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 0.04),
    new THREE.MeshBasicMaterial({ map: labelTexture(label, label === "ORDER" ? "#9e1b1b" : "#243024") })
  );
  stamp.rotation.x = -Math.PI / 2;
  stamp.position.y = 0.014;
  g.add(stamp);
  return g;
}

function envelopeMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.03, 0.2),
    new THREE.MeshLambertMaterial({ color: 0x8a5a32 })
  );
  const seal = new THREE.Mesh(
    new THREE.CircleGeometry(0.025, 10),
    new THREE.MeshLambertMaterial({ color: 0x7a1d1d })
  );
  seal.rotation.x = -Math.PI / 2;
  seal.position.y = 0.012;
  g.add(body, seal);
  return g;
}

function paperStack(color, n) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.01, 0.22),
      new THREE.MeshLambertMaterial({ color })
    );
    p.position.y = i * 0.009;
    p.rotation.y = (i - n / 2) * 0.03;
    g.add(p);
  }
  return g;
}

function notebookMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.03, 0.24),
    new THREE.MeshLambertMaterial({ color: 0x3d4a62 })
  );
  g.add(body);
  return g;
}

function phoneMesh() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.06, 0.12),
    new THREE.MeshLambertMaterial({ color: 0x1d1a16 })
  );
  const hand = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.035, 0.04),
    new THREE.MeshLambertMaterial({ color: 0x161310 })
  );
  hand.position.y = 0.05;
  g.add(base, hand);
  return g;
}

function hangingCloth(color, h) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, h, 0.08),
    new THREE.MeshLambertMaterial({ color })
  );
  return mesh;
}

function makeViggen() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x2a3130 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.7, 6), mat);
  body.rotation.z = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.7), mat);
  wing.position.set(-0.05, 0, 0);
  const canard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.28), mat);
  canard.position.set(0.18, 0.02, 0);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.015), mat);
  fin.position.set(-0.22, 0.1, 0);
  g.add(body, wing, canard, fin);
  return g;
}

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function linoleumTexture() {
  const tex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#8a7354";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const n = 110 + Math.random() * 50;
      ctx.fillStyle = `rgba(${n},${n - 18},${n - 40},0.35)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  tex.repeat.set(6, 4);
  return tex;
}

function wallTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#d5d0b4";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(90,100,70,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  });
}

function woodTexture() {
  const tex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#8b6840";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(60,36,16,${0.08 + Math.random() * 0.12})`;
      ctx.fillRect(0, y, w, 1);
    }
  });
  tex.repeat.set(2, 2);
  return tex;
}

function metalTexture() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#7d8278";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      const v = 100 + Math.random() * 50;
      ctx.fillStyle = `rgba(${v},${v + 4},${v - 4},0.25)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

function blanketTexture() {
  const tex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#4d5a40";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(30,36,24,0.45)";
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 16);
      ctx.lineTo(w, i * 16 + 8);
      ctx.stroke();
    }
  });
  return tex;
}

function frostTexture() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(190,210,220,0.18)";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(235,245,250,0.55)";
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 40);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(230,240,245,0.35)";
    for (let i = 0; i < 80; i++) {
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function duskTexture() {
  return canvasTex(256, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1a2740");
    g.addColorStop(0.55, "#3a4a62");
    g.addColorStop(1, "#8a9098");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function calendarTexture() {
  return canvasTex(256, 340, (ctx, w, h) => {
    ctx.fillStyle = "#f3ead2";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1d3f73";
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = "#f3ead2";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("SAAB", 16, 36);
    ctx.fillStyle = "#1c1914";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("JANUARI 1987", 16, 88);
    ctx.font = "16px sans-serif";
    const days = ["M", "T", "O", "T", "F", "L", "S"];
    days.forEach((d, i) => ctx.fillText(d, 18 + i * 32, 120));
    // January 1987 starts on Thursday
    let day = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 7; col++) {
        const idx = row * 7 + col;
        if (idx < 3 || day > 31) continue;
        const x = 18 + col * 32;
        const y = 150 + row * 32;
        if (day === 1) {
          ctx.fillStyle = "#9e1b1b";
          ctx.fillRect(x - 6, y - 18, 26, 24);
          ctx.fillStyle = "#fff";
        } else {
          ctx.fillStyle = "#1c1914";
        }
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
    ctx.fillStyle = "rgba(243,234,210,0.92)";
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
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, y);
}
