import * as THREE from './vendor/three.module.js';

// The viewer consumes geometry data only. Model files never supply code,
// texture URLs, HTML or shaders. This module is shipped with both Now clients.
const MAX_VERTICES = 200000;
const MAX_FACES = 100000;
const MAX_TRIANGLES = 250000;
const MAX_COORDINATE = 1000000;
const MAX_DRAWING_PIXELS = 2000000;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const vector = value => Array.isArray(value) && value.length === 3 && value.every(v => finite(v) && Math.abs(v) <= MAX_COORDINATE);
const text = (value, fallback = '') => typeof value === 'string' ? value.slice(0, 240) : fallback;
const colour = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#c6c3b9';
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function checkedScene(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.vertices) || !value.vertices.length
      || value.vertices.length > MAX_VERTICES || !value.vertices.every(vector)
      || !Array.isArray(value.faces) || !value.faces.length || value.faces.length > MAX_FACES) {
    throw new Error('Model geometry is unavailable or exceeds the viewer limits.');
  }
  let triangles = 0;
  const faces = value.faces.map((face, index) => {
    const ids = face?.indices;
    if (!Array.isArray(ids) || ids.length < 3 || ids.length > 64
        || !ids.every(i => Number.isInteger(i) && i >= 0 && i < value.vertices.length)) {
      throw new Error('A model face has invalid vertex references.');
    }
    triangles += ids.length - 2;
    return {indices:ids, id:text(face.id, String(index)), label:text(face.label, 'Surface'),
      group:text(face.group, 'shell'), confidence:text(face.confidence, 'estimated'), color:colour(face.color)};
  });
  if (triangles > MAX_TRIANGLES) throw new Error('Model geometry exceeds the viewer limits.');
  const presets = Array.isArray(value.presets) ? value.presets.slice(0, 16).filter(p => p && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(p.id || '')
    && !['overview', 'plan'].includes(p.id) && vector(p.position) && vector(p.target)
    && (!('fov' in p) || finite(p.fov) && p.fov >= 15 && p.fov <= 100)) : [];
  return {...value, faces, presets, units:text(value.units, 'model units')};
}

export class NowModelViewer {
  constructor(container, {onStatus = () => {}, onSelect = () => {}} = {}) {
    if (!(container instanceof Element)) throw new TypeError('A model viewport is required.');
    this.container = container;
    this.onStatus = onStatus;
    this.onSelect = onSelect;
    this.options = {cutaway:true, ceiling:false, furniture:true, adjacent:false};
    this.active = true;
    this.disposed = false;
    this.source = null;
    this.renderer = null;
    this.canvas = null;
    this.scene = null;
    this.groups = [];
    this.frame = 0;
    this.framesRendered = 0;
    this.geometryBytes = 0;
    this.view = 'overview';
    this.pointers = new Map();
    this.pan = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.azimuth = 2.18;
    this.elevation = .58;
    this.distance = 1;
    this.zoom = 1;
    this.fov = 48;
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.container.dataset.noSwipe = '';
    this.container.style.setProperty('touch-action', 'none', 'important');
    this.resizeObserver = new ResizeObserver(() => this.schedule());
    this.resizeObserver.observe(container);
  }

  load(value) {
    this.assertAlive();
    const source = checkedScene(value);
    this.releaseGpu();
    this.source = source;
    this.view = 'overview';
    this.pan.set(0, 0, 0);
    this.zoom = 1;
    this.updateBounds();
    if (this.active) this.createGpu();
    this.setView('overview');
  }

  setView(name) {
    this.assertAlive();
    if (!this.source) return;
    const preset = this.source.presets.find(p => p.id === name);
    if (!['overview', 'plan', '@front', '@side'].includes(name) && !preset) return;
    this.view = name;
    this.pan.set(0, 0, 0);
    this.zoom = 1;
    this.fov = preset?.fov || 48;
    if (preset) {
      for (const key of Object.keys(this.options)) if (typeof preset[key] === 'boolean') this.options[key] = preset[key];
      this.updateBounds();
      this.target.fromArray(preset.target);
      const delta = new THREE.Vector3().fromArray(preset.position).sub(this.target);
      this.distance = Math.max(.01, delta.length());
      this.azimuth = Math.atan2(delta.y, delta.x);
      this.elevation = Math.atan2(delta.z, Math.hypot(delta.x, delta.y));
      this.customDistance = true;
    } else {
      this.customDistance = false;
      this.azimuth = name === '@front' ? -Math.PI / 2 : name === '@side' ? 0 : 2.18;
      this.elevation = name === '@front' || name === '@side' ? 0 : .58;
      this.target.copy(this.bounds.getCenter(new THREE.Vector3()));
      // Aim at the occupied room rather than the empty top half of its box.
      this.target.z = this.bounds.min.z + this.size.z * .42;
    }
    this.clearSelection();
    this.schedule();
  }

  setOptions(value = {}) {
    this.assertAlive();
    let boundsChanged = false;
    for (const key of Object.keys(this.options)) {
      if (typeof value[key] !== 'boolean' || value[key] === this.options[key]) continue;
      this.options[key] = value[key];
      if (key === 'adjacent') boundsChanged = true;
    }
    if (this.source && boundsChanged) {
      this.updateBounds();
      if (!this.customDistance) {
        this.target.copy(this.bounds.getCenter(new THREE.Vector3()));
        this.target.z = this.bounds.min.z + this.size.z * .42;
      }
    }
    this.schedule();
  }

  setActive(value) {
    this.assertAlive();
    const active = !!value;
    if (active === this.active) return;
    this.active = active;
    if (!active) this.releaseGpu();
    else if (this.source) {
      this.createGpu();
      this.schedule();
    }
  }

  dispose() {
    if (this.disposed) return;
    this.releaseGpu();
    this.resizeObserver.disconnect();
    this.source = null;
    this.disposed = true;
  }

  exportPNG() {
    this.assertAlive();
    if (!this.active || !this.renderer || !this.canvas) return Promise.reject(new Error('Open the model before saving its view.'));
    this.render();
    return new Promise((resolve, reject) => {
      try { this.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The model image could not be saved.')), 'image/png'); }
      catch (error) { reject(error); }
    });
  }

  getDiagnostics() {
    const r = this.renderer;
    let samples = 1;
    if (r) samples = Math.max(1, r.getContext().getParameter(r.getContext().SAMPLES) || 1);
    const width = this.canvas?.width || 0, height = this.canvas?.height || 0;
    return {active:this.active, ready:!!r, view:this.view, options:{...this.options},
      frames:this.framesRendered, drawCalls:r?.info.render.calls || 0, triangles:r?.info.render.triangles || 0,
      geometries:r?.info.memory.geometries || 0, textures:r?.info.memory.textures || 0,
      estimatedGeometryBytes:this.geometryBytes,
      estimatedFramebufferBytes:width * height * (8 * samples + 4),
      pixelRatio:r?.getPixelRatio() || 0, canvas:[width, height],
      cameraPosition:this.camera?.position.toArray() || null, target:this.target.clone().add(this.pan).toArray()};
  }

  assertAlive() {
    if (this.disposed) throw new Error('The model viewer has been disposed.');
  }

  updateBounds() {
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    const used = new Set();
    for (const face of this.source.faces) {
      if (!this.options.adjacent && face.group === 'adjacent') continue;
      for (const index of face.indices) { used.add(index); box.expandByPoint(point.fromArray(this.source.vertices[index])); }
    }
    if (box.isEmpty()) throw new Error('The model has no visible geometry.');
    this.bounds = box;
    this.size = box.getSize(new THREE.Vector3());
    this.diagonal = Math.max(.1, this.size.length());
    this.fitIndices = [...used];
  }

  createGpu() {
    if (this.renderer || !this.source || !this.active) return;
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Interactive three-dimensional model');
    canvas.dataset.noSwipe = '';
    Object.assign(canvas.style, {display:'block', width:'100%', height:'100%', overscrollBehavior:'contain'});
    canvas.style.setProperty('touch-action', 'none', 'important');
    this.container.append(canvas);
    this.canvas = canvas;
    try {
      const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.5));
      renderer.setClearColor('#edf1f0', 1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;
      this.scene = new THREE.Scene();
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0xada59a, 2.1));
      const light = new THREE.DirectionalLight(0xffffff, 2.4); light.position.set(-8, 10, 25); this.scene.add(light);
      const fill = new THREE.DirectionalLight(0xcbdce6, .75); fill.position.set(15, -12, 8); this.scene.add(fill);
      this.perspective = new THREE.PerspectiveCamera(this.fov, 1, .02, this.diagonal * 100);
      this.perspective.up.set(0, 0, 1);
      this.orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, .02, this.diagonal * 100);
      this.orthographic.up.set(0, 1, 0);
      this.buildGeometry();
      this.bindInput();
      this.onStatus('');
    } catch (error) {
      this.releaseGpu();
      this.onStatus('GPU rendering is unavailable on this device.');
      throw error;
    }
  }

  buildGeometry() {
    const buckets = new Map();
    const parameters = this.source.parameters || {};
    const roomPlanes = finite(parameters.width) && parameters.width > 0 && finite(parameters.length) && parameters.length > 0;
    const near = (ids, axis, value) => finite(value) && ids.every(i => Math.abs(this.source.vertices[i][axis] - value) < .08);
    this.geometryBytes = 0;
    this.source.faces.forEach((face, index) => {
      const plane = face.group !== 'shell' || !roomPlanes ? '' : near(face.indices, 0, 0) ? 'x0'
        : near(face.indices, 0, parameters.width) ? 'x1' : near(face.indices, 1, 0) ? 'y0'
          : near(face.indices, 1, -parameters.length) ? 'y1' : '';
      const key = [face.group, face.color, plane].join(':');
      if (!buckets.has(key)) buckets.set(key, {group:face.group, plane, color:face.color, positions:[], edges:[], edgeKeys:new Set(), faceIds:[]});
      if (buckets.size > 256) throw new Error('The model uses more material groups than this viewer supports.');
      const bucket = buckets.get(key);
      for (let i = 1; i < face.indices.length - 1; i++) {
        for (const id of [face.indices[0], face.indices[i], face.indices[i + 1]]) bucket.positions.push(...this.source.vertices[id]);
        bucket.faceIds.push(index);
      }
      for (let i = 0; i < face.indices.length; i++) {
        const a = this.source.vertices[face.indices[i]], b = this.source.vertices[face.indices[(i + 1) % face.indices.length]];
        const edge = [a.join(','), b.join(',')].sort().join('|');
        if (bucket.edgeKeys.has(edge)) continue;
        bucket.edgeKeys.add(edge); bucket.edges.push(...a, ...b);
      }
    });
    for (const bucket of buckets.values()) {
      const node = new THREE.Group();
      node.userData.group = bucket.group; node.userData.plane = bucket.plane;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
      geometry.computeVertexNormals(); geometry.computeBoundingSphere();
      const glass = bucket.group === 'windows';
      const material = new THREE.MeshStandardMaterial({color:bucket.color, side:THREE.DoubleSide,
        roughness:.86, metalness:0, transparent:glass, opacity:glass ? .32 : 1,
        depthWrite:!glass, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1});
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.faceIds = bucket.faceIds;
      node.add(mesh);
      const edgeGeometry = new THREE.BufferGeometry();
      edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.edges, 3));
      const edgeMaterial = new THREE.LineBasicMaterial({color:bucket.group === 'anchor' ? '#087f7a' : '#5f6b70', transparent:true, opacity:.52});
      node.add(new THREE.LineSegments(edgeGeometry, edgeMaterial));
      this.scene.add(node); this.groups.push(node);
      this.geometryBytes += geometry.attributes.position.array.byteLength + geometry.attributes.normal.array.byteLength + edgeGeometry.attributes.position.array.byteLength;
    }
  }

  releaseGpu() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.inputAbort?.abort(); this.inputAbort = null;
    this.pointers.clear(); this.gesture = null;
    if (this.scene) this.scene.traverse(object => {
      object.geometry?.dispose();
      for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) material.dispose();
    });
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
    this.renderer = null; this.scene = null; this.groups = []; this.selection = null; this.camera = null;
    this.geometryBytes = 0;
    this.canvas?.remove(); this.canvas = null;
  }

  schedule() {
    if (this.frame || !this.active || this.disposed || !this.renderer) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  render() {
    if (!this.active || !this.renderer || !this.source) return;
    const width = Math.floor(this.container.clientWidth), height = Math.floor(this.container.clientHeight);
    if (width < 1 || height < 1) return;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 1.5, Math.sqrt(MAX_DRAWING_PIXELS / (width * height)));
    if (Math.abs(this.renderer.getPixelRatio() - ratio) > 1e-8) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const aspect = width / height, target = this.target.clone().add(this.pan);
    if (this.view === 'plan') {
      const camera = this.orthographic, span = Math.max(this.size.y * 1.12, this.size.x * 1.12 / aspect, .1) * this.zoom;
      camera.left = -span * aspect / 2; camera.right = span * aspect / 2;
      camera.top = span / 2; camera.bottom = -span / 2;
      camera.position.set(target.x, target.y, this.bounds.max.z + this.diagonal * 3);
      camera.lookAt(target.x, target.y, this.bounds.min.z); camera.updateProjectionMatrix(); this.camera = camera;
    } else {
      const camera = this.perspective;
      camera.fov = this.fov; camera.aspect = aspect; camera.updateProjectionMatrix();
      const distance = (this.customDistance ? this.distance : this.fitDistance(aspect)) * this.zoom;
      camera.position.set(target.x + distance * Math.cos(this.elevation) * Math.cos(this.azimuth),
        target.y + distance * Math.cos(this.elevation) * Math.sin(this.azimuth), target.z + distance * Math.sin(this.elevation));
      camera.lookAt(target); this.camera = camera;
    }
    this.updateVisibility();
    this.renderer.render(this.scene, this.camera);
    this.framesRendered++;
  }

  fitDistance(aspect) {
    const outward = new THREE.Vector3(Math.cos(this.elevation) * Math.cos(this.azimuth),
      Math.cos(this.elevation) * Math.sin(this.azimuth), Math.sin(this.elevation));
    const forward = outward.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 0, 1)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const vertical = Math.tan(this.fov * Math.PI / 360) * .95, horizontal = vertical * aspect;
    const point = new THREE.Vector3();
    let distance = .1;
    for (const index of this.fitIndices) {
      point.fromArray(this.source.vertices[index]).sub(this.target);
      const depthOffset = outward.dot(point);
      distance = Math.max(distance, depthOffset + Math.abs(right.dot(point)) / horizontal,
        depthOffset + Math.abs(up.dot(point)) / vertical, depthOffset + .04);
    }
    return distance;
  }

  updateVisibility() {
    const p = this.source.parameters || {}, camera = this.camera;
    const midpoint = this.bounds.getCenter(new THREE.Vector3());
    const middleX = finite(p.width) ? p.width / 2 : midpoint.x, middleY = finite(p.length) ? -p.length / 2 : midpoint.y;
    for (const node of this.groups) {
      const {group, plane} = node.userData;
      let visible = !(group === 'ceiling' || group === 'roof') || this.options.ceiling;
      if (this.view === 'plan' && ['ceiling', 'roof', 'beam'].includes(group)) visible = false;
      if (group === 'furniture' && !this.options.furniture || group === 'adjacent' && !this.options.adjacent) visible = false;
      if (this.options.cutaway && this.view !== 'plan') {
        if (plane === 'x0' && camera.position.x < middleX || plane === 'x1' && camera.position.x > middleX
          || plane === 'y0' && camera.position.y > middleY || plane === 'y1' && camera.position.y < middleY) visible = false;
      }
      node.visible = visible;
    }
  }

  clearSelection() {
    if (this.selection) {
      this.scene?.remove(this.selection); this.selection.geometry.dispose(); this.selection.material.dispose(); this.selection = null;
    }
    this.onSelect(null);
  }

  selectAt(clientX, clientY) {
    if (!this.camera || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const meshes = this.groups.filter(group => group.visible).flatMap(group => group.children.filter(object => object.isMesh));
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    this.clearSelection();
    if (!hit || !Number.isInteger(hit.faceIndex)) { this.schedule(); return; }
    const face = this.source.faces[hit.object.userData.faceIds[hit.faceIndex]];
    if (!face) return;
    const points = face.indices.flatMap((index, i) => [...this.source.vertices[index], ...this.source.vertices[face.indices[(i + 1) % face.indices.length]]]);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.selection = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({color:'#c67d12', depthTest:false}));
    this.selection.renderOrder = 10; this.scene.add(this.selection);
    this.onSelect({id:face.id, label:face.label, group:face.group, confidence:face.confidence});
    this.schedule();
  }

  bindInput() {
    const canvas = this.canvas, controller = new AbortController(), signal = controller.signal;
    this.inputAbort = controller;
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault(); this.onStatus('Graphics rendering paused. The model can reopen when the graphics context returns.');
    }, {signal});
    canvas.addEventListener('webglcontextrestored', () => { this.onStatus(''); this.schedule(); }, {signal});
    // Bubble containment keeps Now's outer swipe strip out of the gesture.
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(type, event => {
      event.stopPropagation(); if (event.cancelable) event.preventDefault();
    }, {passive:false, signal});
    canvas.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); }, {signal});
    canvas.addEventListener('pointerdown', event => {
      event.preventDefault(); event.stopPropagation(); canvas.focus({preventScroll:true}); canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (this.pointers.size === 1) this.gesture = {start:[event.clientX, event.clientY], last:[event.clientX, event.clientY], moved:false, pan:event.shiftKey || event.button === 2 || this.view === 'plan'};
      else if (this.pointers.size === 2) {
        const points = [...this.pointers.values()];
        this.gesture = {pinch:Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]), zoom:this.zoom,
          center:[(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2], moved:true};
      }
    }, {signal});
    canvas.addEventListener('pointermove', event => {
      if (!this.pointers.has(event.pointerId) || !this.gesture) return;
      event.preventDefault(); event.stopPropagation(); this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
      const gesture = this.gesture;
      if (this.pointers.size === 2 && gesture.pinch) {
        const points = [...this.pointers.values()], distance = Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]);
        this.zoom = clamp(gesture.zoom * gesture.pinch / Math.max(distance, 1), .12, 8);
        this.schedule(); return;
      }
      if (!gesture.last) return;
      const dx = event.clientX - gesture.last[0], dy = event.clientY - gesture.last[1]; gesture.last = [event.clientX, event.clientY];
      if (Math.hypot(event.clientX - gesture.start[0], event.clientY - gesture.start[1]) > 4) gesture.moved = true;
      if (gesture.pan) {
        const scale = this.diagonal * this.zoom / Math.max(this.container.clientHeight, 1);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        this.pan.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale);
      } else {
        this.azimuth -= dx * .008; this.elevation = clamp(this.elevation + dy * .006, -1.45, 1.45);
      }
      this.schedule();
    }, {signal});
    const end = event => {
      if (!this.pointers.has(event.pointerId)) return;
      event.stopPropagation();
      if (this.pointers.size === 1 && this.gesture && !this.gesture.moved) this.selectAt(event.clientX, event.clientY);
      this.pointers.delete(event.pointerId); this.gesture = null;
    };
    canvas.addEventListener('pointerup', end, {signal});
    canvas.addEventListener('pointercancel', event => { event.stopPropagation(); this.pointers.delete(event.pointerId); this.gesture = null; }, {signal});
    canvas.addEventListener('wheel', event => {
      event.preventDefault(); event.stopPropagation(); this.zoom = clamp(this.zoom * Math.exp(event.deltaY * .001), .12, 8); this.schedule();
    }, {passive:false, signal});
    canvas.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.clearSelection(); this.schedule(); return; }
      if (event.key === '+' || event.key === '=') this.zoom = clamp(this.zoom / 1.12, .12, 8);
      else if (event.key === '-') this.zoom = clamp(this.zoom * 1.12, .12, 8);
      else if (this.view !== 'plan' && event.key === 'ArrowLeft') this.azimuth -= .12;
      else if (this.view !== 'plan' && event.key === 'ArrowRight') this.azimuth += .12;
      else if (this.view !== 'plan' && event.key === 'ArrowUp') this.elevation = clamp(this.elevation + .08, -1.45, 1.45);
      else if (this.view !== 'plan' && event.key === 'ArrowDown') this.elevation = clamp(this.elevation - .08, -1.45, 1.45);
      else return;
      event.preventDefault(); event.stopPropagation(); this.schedule();
    }, {signal});
  }
}
