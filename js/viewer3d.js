/**
 * Rainpack3DViewer (Classic Global Script — Works on file:// AND http://)
 * Renders Full PBR 3D RAINPACK models with OrbitControls, smooth angle presets,
 * untainted data-URI textures, and IntersectionObserver GPU pause/resume.
 */
(function () {
  const THREE = window.THREE;
  const { OrbitControls, FBXLoader, GLTFLoader, RoomEnvironment } = window.THREE_ADDONS;

  // Tiny 1x1 transparent PNG to silence any internal FBX external texture lookup on file://
  const BLANK_TEX_DATA_URI =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  const sharedTextureCache = new Map();

  function base64ToArrayBuffer(b64) {
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-model-bundle="${src}"]`);
      if (existing) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.dataset.modelBundle = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
      document.body.appendChild(script);
    });
  }

  class Rainpack3DViewer {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.callbacks = callbacks;
      this.textureLoader = new THREE.TextureLoader();
      this.activeGroup = null;
      this.wireframe = false;
      this.autoRotate = true;
      this.isVisible = true;
      this.weatherMode = 'studio';

      this.cameraAnim = null;
      this.baseDistance = 3.65;
      this.centerTarget = new THREE.Vector3(0, 1.0, 0);

      this._initRenderer();
      this._initScene();
      this._initLights();
      this._initControls();
      this._bindEvents();
      this._animate();
    }

    _initRenderer() {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    _initScene() {
      this.scene = new THREE.Scene();

      const width = this.canvas.clientWidth || 800;
      const height = this.canvas.clientHeight || 600;
      this.camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 100);
      this.camera.position.set(0, 1.2, 3.6);

      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      this.envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTexture;
      pmremGenerator.dispose();

      // Soft contact shadow plane directly beneath the bag
      const shadowGeo = new THREE.PlaneGeometry(14, 14);
      const shadowMat = new THREE.ShadowMaterial({ opacity: 0.24 });
      this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      this.shadowPlane.rotation.x = -Math.PI / 2;
      this.shadowPlane.position.y = 0;
      this.shadowPlane.receiveShadow = true;
      this.scene.add(this.shadowPlane);

      this.resize();
    }

    _initLights() {
      this.hemiLight = new THREE.HemisphereLight(0xf6faff, 0x243b61, 0.92);
      this.scene.add(this.hemiLight);

      this.keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
      this.keyLight.position.set(3.4, 6.8, 5.2);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 18;
      const d = 2.0;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0003;
      this.keyLight.shadow.radius = 5;
      this.scene.add(this.keyLight);

      this.fillLight = new THREE.DirectionalLight(0xdff3ff, 0.78);
      this.fillLight.position.set(-4.8, 3.0, 3.8);
      this.scene.add(this.fillLight);

      this.rimLight = new THREE.DirectionalLight(0x88d4ff, 0.85);
      this.rimLight.position.set(-2.2, 4.5, -5.2);
      this.scene.add(this.rimLight);
    }

    _initControls() {
      this.controls = new OrbitControls(this.camera, this.canvas);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.065;
      this.controls.rotateSpeed = 0.85;
      this.controls.zoomSpeed = 0.85;
      this.controls.enableZoom = true;
      this.controls.panSpeed = 0.55;
      this.controls.minDistance = 1.4;
      this.controls.maxDistance = 7.5;
      this.controls.maxPolarAngle = Math.PI * 0.495;
      this.controls.target.copy(this.centerTarget);
      this.controls.autoRotate = this.autoRotate;
      this.controls.autoRotateSpeed = 0.9;

      this.controls.addEventListener('start', () => {
        this.cameraAnim = null;
      });
    }

    _bindEvents() {
      this._onResize = () => this.resize();
      window.addEventListener('resize', this._onResize);

      if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.canvas.parentElement);
      }

      if (typeof IntersectionObserver !== 'undefined') {
        this._io = new IntersectionObserver(
          (entries) => {
            this.isVisible = entries[0]?.isIntersecting ?? true;
          },
          { threshold: 0.02 }
        );
        this._io.observe(this.canvas);
      }
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      if (width === 0 || height === 0) return;

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    }

    setWeatherMode(mode) {
      this.weatherMode = mode;
      if (mode === 'storm') {
        this.shadowPlane.material.opacity = 0.45;
        this.renderer.toneMappingExposure = 1.18;
        this.rimLight.intensity = 1.35;
      } else if (mode === 'clean') {
        this.shadowPlane.material.opacity = 0.2;
        this.renderer.toneMappingExposure = 1.05;
        this.rimLight.intensity = 0.65;
      } else {
        this.shadowPlane.material.opacity = 0.24;
        this.renderer.toneMappingExposure = 1.08;
        this.rimLight.intensity = 0.85;
      }
    }

    setAutoRotate(enabled) {
      this.autoRotate = Boolean(enabled);
      this.controls.autoRotate = this.autoRotate;
    }

    setWireframe(enabled) {
      this.wireframe = Boolean(enabled);
      if (!this.activeGroup) return;
      this.activeGroup.traverse((child) => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if ('wireframe' in m) m.wireframe = this.wireframe;
          });
        }
      });
    }

    _resolveTextureSrc(path) {
      if (!path) return null;
      if (window.__RAINPACK_TEXTURES && window.__RAINPACK_TEXTURES[path]) {
        return window.__RAINPACK_TEXTURES[path];
      }
      return path;
    }

    _loadTexture(path, isColor = false) {
      if (!path) return Promise.resolve(null);
      const cacheKey = `${path}|${isColor ? 'srgb' : 'linear'}`;
      if (sharedTextureCache.has(cacheKey)) {
        return Promise.resolve(sharedTextureCache.get(cacheKey));
      }
      const src = this._resolveTextureSrc(path);
      return new Promise((resolve) => {
        this.textureLoader.load(
          src,
          (tex) => {
            tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
            tex.needsUpdate = true;
            sharedTextureCache.set(cacheKey, tex);
            resolve(tex);
          },
          undefined,
          () => resolve(null)
        );
      });
    }

    async _loadProductTextures(texConfig) {
      if (!texConfig) return null;
      const [base, normal, roughness, metallic, orm, logo] = await Promise.all([
        this._loadTexture(texConfig.base, true),
        this._loadTexture(texConfig.normal, false),
        this._loadTexture(texConfig.roughness, false),
        this._loadTexture(texConfig.metallic, false),
        this._loadTexture(texConfig.orm, false),
        this._loadTexture(texConfig.logo, true)
      ]);
      return { base, normal, roughness, metallic, orm, logo };
    }

    _createSafeManager(texConfig) {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        const lower = decodeURIComponent(url).toLowerCase();
        if (
          lower.endsWith('.fbx') ||
          lower.endsWith('.glb') ||
          lower.endsWith('.gltf') ||
          lower.startsWith('blob:') ||
          lower.startsWith('data:')
        ) {
          return url;
        }
        // Remap any FBX internal texture references to our embedded data URIs (0 CORS / 0 404s!)
        if (texConfig) {
          if (lower.includes('screenshot') || lower.includes('logo')) {
            return this._resolveTextureSrc(texConfig.logo) || BLANK_TEX_DATA_URI;
          }
          if (lower.includes('normal')) {
            return this._resolveTextureSrc(texConfig.normal) || BLANK_TEX_DATA_URI;
          }
          if (lower.includes('roughness') && lower.includes('metallic')) {
            return this._resolveTextureSrc(texConfig.orm || texConfig.roughness) || BLANK_TEX_DATA_URI;
          }
          if (lower.includes('roughness')) {
            return this._resolveTextureSrc(texConfig.roughness || texConfig.orm) || BLANK_TEX_DATA_URI;
          }
          if (lower.includes('metallic')) {
            return this._resolveTextureSrc(texConfig.metallic || texConfig.orm) || BLANK_TEX_DATA_URI;
          }
          if (lower.includes('texture_pbr') || lower.endsWith('.png') || lower.endsWith('.jpg')) {
            return this._resolveTextureSrc(texConfig.base) || BLANK_TEX_DATA_URI;
          }
        }
        return BLANK_TEX_DATA_URI;
      });
      return manager;
    }

    async loadProduct(product) {
      try {
        this.callbacks.onProgress?.(18, 'Loading PBR textures...');
        const textures = await this._loadProductTextures(product.textures);

        const isFileProtocol = window.location.protocol === 'file:';
        let rawGroup;

        if (isFileProtocol && product.bundleScript) {
          this.callbacks.onProgress?.(45, 'Loading local 3D bundle...');
          await loadScriptOnce(product.bundleScript);
          const b64 = window.__RAINPACK_MODELS && window.__RAINPACK_MODELS[product.id];
          if (!b64) throw new Error('Embedded 3D data not found');

          this.callbacks.onProgress?.(78, 'Parsing 3D geometry...');
          await new Promise((r) => setTimeout(r, 20));
          const buffer = base64ToArrayBuffer(b64);
          // Free base64 string immediately after decoding to keep RAM low
          delete window.__RAINPACK_MODELS[product.id];

          const loader = new FBXLoader(this._createSafeManager(product.textures));
          rawGroup = loader.parse(buffer, '');
        } else {
          rawGroup = await this._loadFromUrl(product.modelUrl, product.modelFormat, product.textures);
        }

        this.callbacks.onProgress?.(96, 'Finalizing studio lighting...');
        const normalized = this._normalizeModel(rawGroup, product.defaultRotationY || 0, textures);
        this._displayGroup(normalized);
        this.setAngle('front', true);
        this.callbacks.onReady?.(product);
      } catch (err) {
        console.error(`3D Load Error (${product.id}):`, err);
        this.callbacks.onError?.(product, err);
      }
    }

    async loadLocalFile(file) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!['fbx', 'glb', 'gltf'].includes(ext)) {
        throw new Error('Vui lòng chọn file định dạng .fbx, .glb hoặc .gltf');
      }
      const buffer = await file.arrayBuffer();
      let rawGroup;
      if (ext === 'glb' || ext === 'gltf') {
        const loader = new GLTFLoader(this._createSafeManager(null));
        rawGroup = await new Promise((resolve, reject) => {
          loader.parse(buffer, '', (gltf) => resolve(gltf.scene), reject);
        });
      } else {
        const loader = new FBXLoader(this._createSafeManager(null));
        rawGroup = loader.parse(buffer, '');
      }
      const normalized = this._normalizeModel(rawGroup, 0, null);
      this._displayGroup(normalized);
      this.setAngle('front', true);
    }

    _loadFromUrl(url, formatHint, texConfig) {
      const ext = (formatHint || url.split('.').pop() || '').toLowerCase().split('?')[0];
      const manager = this._createSafeManager(texConfig);

      return new Promise((resolve, reject) => {
        const onProgress = (xhr) => {
          if (xhr.lengthComputable && xhr.total > 0) {
            const pct = Math.min(95, Math.round((xhr.loaded / xhr.total) * 100));
            const mb = (xhr.loaded / (1024 * 1024)).toFixed(1);
            const tot = (xhr.total / (1024 * 1024)).toFixed(1);
            this.callbacks.onProgress?.(pct, `${mb} / ${tot} MB`);
          }
        };

        if (ext === 'glb' || ext === 'gltf') {
          new GLTFLoader(manager).load(url, (gltf) => resolve(gltf.scene), onProgress, reject);
        } else {
          new FBXLoader(manager).load(url, resolve, onProgress, reject);
        }
      });
    }

    _normalizeModel(object, defaultRotationY = 0, textures = null) {
      const removeList = [];
      object.traverse((child) => {
        const n = (child.name || '').toLowerCase();
        if (child.isLight || child.isCamera || n.includes('backup')) removeList.push(child);
      });
      removeList.forEach((node) => node.parent?.remove(node));

      const wrapper = new THREE.Group();
      wrapper.add(object);

      object.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;

        const meshName = (child.name || '').toLowerCase();
        const firstMat = Array.isArray(child.material) ? child.material[0] : child.material;
        const matName = (firstMat?.name || '').toLowerCase();
        const isLogoMesh = meshName.includes('logo') || matName.includes('screenshot');

        if (textures && isLogoMesh && textures.logo) {
          child.material = new THREE.MeshStandardMaterial({
            map: textures.logo,
            transparent: true,
            alphaTest: 0.08,
            roughness: 0.4,
            metalness: 0.04,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
          });
          child.castShadow = false;
          return;
        }

        if (textures && !isLogoMesh && textures.base) {
          child.material = new THREE.MeshStandardMaterial({
            map: textures.base,
            normalMap: textures.normal || null,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughnessMap: textures.roughness || textures.orm || null,
            metalnessMap: textures.metallic || textures.orm || null,
            roughness: textures.roughness || textures.orm ? 0.92 : 0.74,
            metalness: textures.metallic || textures.orm ? 0.85 : 0.06,
            envMapIntensity: 0.65
          });
          return;
        }

        const materials = Array.isArray(child.material) ? child.material : [child.material];
        const upgraded = materials.map((mat) => {
          if (!mat) return mat;
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.needsUpdate = true;
            return mat;
          }
          return new THREE.MeshStandardMaterial({
            color: 0x2a456e,
            roughness: 0.76,
            metalness: 0.05
          });
        });
        child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
      });

      wrapper.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(object);
      const size = new THREE.Vector3();
      box.getSize(size);

      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.05 / maxDim;
      object.scale.multiplyScalar(scale);

      wrapper.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(object);
      const scaledCenter = new THREE.Vector3();
      const scaledSize = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      scaledBox.getSize(scaledSize);

      object.position.x -= scaledCenter.x;
      object.position.z -= scaledCenter.z;
      object.position.y -= scaledBox.min.y;

      wrapper.rotation.y = defaultRotationY;
      wrapper.userData.modelWidth = scaledSize.x;
      wrapper.userData.modelHeight = scaledSize.y;
      wrapper.userData.modelRadius = Math.max(scaledSize.x, scaledSize.y, scaledSize.z) * 0.52;

      return wrapper;
    }

    _displayGroup(group) {
      if (this.activeGroup) this.scene.remove(this.activeGroup);
      this.activeGroup = group;
      this.scene.add(this.activeGroup);
      this.setWireframe(this.wireframe);

      const w = group.userData.modelWidth || 1.8;
      const h = group.userData.modelHeight || 2.0;
      const r = group.userData.modelRadius || 1.05;
      this.centerTarget.set(0, h * 0.5, 0);

      const vFov = THREE.MathUtils.degToRad(this.camera.fov);
      const aspect = Math.max(0.65, this.camera.aspect || 1);
      const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);
      const fitHeightDist = (h * 0.5) / Math.tan(vFov * 0.5);
      const fitWidthDist = (w * 0.5) / Math.tan(hFov * 0.5);
      this.baseDistance = Math.max(3.65, fitHeightDist * 1.56, fitWidthDist * 1.62, r * 3.35);
      this.controls.target.copy(this.centerTarget);
    }

    setAngle(preset = 'front', instant = false) {
      const d = this.baseDistance;
      const t = this.centerTarget.clone();

      const offsets = {
        front: new THREE.Vector3(0, d * 0.08, d),
        hero: new THREE.Vector3(d * 0.48, d * 0.24, d * 0.82),
        back: new THREE.Vector3(0, d * 0.1, -d),
        left: new THREE.Vector3(-d, d * 0.1, 0.02),
        right: new THREE.Vector3(d, d * 0.1, 0.02),
        top: new THREE.Vector3(0.01, d * 1.04, d * 0.28)
      };

      const endPos = t.clone().add(offsets[preset] || offsets.front);

      if (instant) {
        this.cameraAnim = null;
        this.camera.position.copy(endPos);
        this.controls.target.copy(t);
        this.controls.update();
        return;
      }

      this.cameraAnim = {
        startPos: this.camera.position.clone(),
        endPos,
        startTarget: this.controls.target.clone(),
        endTarget: t,
        startTime: performance.now(),
        duration: 620
      };
    }

    zoomBy(factor) {
      this.cameraAnim = null;
      const offset = this.camera.position.clone().sub(this.controls.target);
      const nextLen = THREE.MathUtils.clamp(
        offset.length() * factor,
        this.controls.minDistance,
        this.controls.maxDistance
      );
      offset.setLength(nextLen);
      this.camera.position.copy(this.controls.target).add(offset);
      this.controls.update();
    }

    _animate() {
      this._rafId = requestAnimationFrame(() => this._animate());
      if (!this.isVisible) return;

      if (this.cameraAnim) {
        const elapsed = performance.now() - this.cameraAnim.startTime;
        const rawT = Math.min(1, elapsed / this.cameraAnim.duration);
        const ease = 1 - Math.pow(1 - rawT, 3);
        this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
        this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, ease);
        if (rawT >= 1) this.cameraAnim = null;
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }
  }

  window.Rainpack3DViewer = Rainpack3DViewer;
})();
