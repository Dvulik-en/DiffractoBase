import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGlbArrayBuffer } from '../utils/glbCache';
import { CubeIcon, RefreshIcon } from './ui/Icons';

interface GlbViewerProps {
  glbUrl?: string | null;
  posterUrl?: string | null;
  title?: string;
}

class ViewerErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {}
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value && typeof value === 'object' && 'isTexture' in value) {
            (value as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

const ThreeCanvas: React.FC<{
  url: string;
  posterUrl?: string | null;
  onError: (msg: string) => void;
}> = ({ url, posterUrl, onError }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const resetFnRef = useRef<() => void>(() => {});
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let loadedRoot: THREE.Object3D | null = null;

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef2f0');

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.01, 100);
    camera.position.set(2.4, 1.8, 2.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcad6cf, 1.25);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.35);
    dir.position.set(5, 8, 6);
    scene.add(dir);
    const fill = new THREE.DirectionalLight(0xd9e4de, 0.65);
    fill.position.set(-4, 3, -5);
    scene.add(fill);

    const grid = new THREE.GridHelper(6, 12, 0xb8c8be, 0xd9e2dd);
    scene.add(grid);

    const defaultCamPos = new THREE.Vector3(2.4, 1.8, 2.8);
    const defaultTarget = new THREE.Vector3(0, 0.5, 0);

    resetFnRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
    };

    setLoading(true);
    setProgress(0);

    const loader = new GLTFLoader();

    loadGlbArrayBuffer(url, (pct) => {
      if (!disposed) setProgress(pct);
    })
      .then((buffer) => {
        if (disposed) return;
        loader.parse(
          buffer,
          '',
          (gltf) => {
            if (disposed) {
              disposeObject3D(gltf.scene);
              return;
            }
            loadedRoot = gltf.scene;
            const box = new THREE.Box3().setFromObject(loadedRoot);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const scale = 2.0 / maxDim;
            loadedRoot.scale.setScalar(scale);
            loadedRoot.position.sub(center.multiplyScalar(scale));
            loadedRoot.position.y += (size.y * scale) / 2;

            scene.add(loadedRoot);

            defaultTarget.set(0, Math.max(0.3, (size.y * scale) / 2), 0);
            defaultCamPos.set(2.2, Math.max(1.2, size.y * scale * 0.9), 2.6);
            resetFnRef.current();
            setLoading(false);
          },
          () => {
            if (!disposed) {
              setLoading(false);
              onError('Не удалось разобрать 3D-модель (.glb).');
            }
          }
        );
      })
      .catch(() => {
        if (!disposed) {
          setLoading(false);
          onError('Не удалось загрузить 3D-модель (.glb).');
        }
      });

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
        scene.remove(loadedRoot);
      }
      disposeObject3D(grid);
      renderer.dispose();
      renderer.forceContextLoss();
      container.innerHTML = '';
    };
  }, [url, onError]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        className={`w-full h-full transition-opacity duration-300 ${loading ? 'opacity-0' : 'opacity-100'}`}
      />
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#eef2f0] gap-2.5">
          {posterUrl && (
            <img src={posterUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-55" />
          )}
          <div className="relative z-10 flex flex-col items-center gap-2 bg-white/80 backdrop-blur rounded-2xl px-4 py-2.5 shadow-sm border border-[#DFDEE1]">
            <div className="w-5 h-5 rounded-full border-2 border-[#93B1A2]/35 border-t-[#7B9E8B] animate-spin" />
            <span className="text-[11px] font-medium text-[#3d3f40] tabular-nums">
              {progress !== null && progress > 0 && progress < 100
                ? `Загрузка 3D… ${progress}%`
                : 'Подготовка 3D-сцены…'}
            </span>
            {progress !== null && progress > 0 && progress < 100 && (
              <div className="w-32 h-1.5 rounded-full bg-[#EAEFEE] overflow-hidden">
                <div
                  className="h-full bg-[#7B9E8B] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}
      {!loading && (
        <button
          type="button"
          onClick={() => resetFnRef.current()}
          className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/85 backdrop-blur border border-[#DFDEE1] text-[11px] font-medium text-[#3d3f40] hover:bg-white transition shadow-sm"
        >
          <RefreshIcon className="w-3.5 h-3.5 text-[#7B9E8B]" />
          Сбросить камеру
        </button>
      )}
    </div>
  );
};

export const GlbViewer: React.FC<GlbViewerProps> = ({ glbUrl, posterUrl, title = '3D-модель' }) => {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [glbUrl]);

  return (
    <div className="relative w-full h-56 rounded-2xl overflow-hidden border border-[#A3BBB5]/45 bg-gradient-to-br from-[#eef2f0] to-[#e2eae5]">
      {glbUrl && !error ? (
        <ViewerErrorBoundary
          fallback={
            <div className="w-full h-full flex items-center justify-center text-xs text-[#7A3535] p-4 text-center">
              Ошибка инициализации WebGL-просмотрщика.
            </div>
          }
        >
          <ThreeCanvas url={glbUrl} posterUrl={posterUrl} onError={(msg) => setError(msg)} />
        </ViewerErrorBoundary>
      ) : (
        <div className="relative w-full h-full flex flex-col items-center justify-center">
          {posterUrl ? (
            <img src={posterUrl} alt={title} className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-[#7B9E8B]/75">
              <CubeIcon className="w-12 h-12" />
              <span className="text-xs font-medium">{error ? title : '3D-модель не загружена'}</span>
            </div>
          )}

          {error && (
            <div className="absolute bottom-2.5 inset-x-3 rounded-xl bg-[#fff5f5]/95 border border-[#b56565]/30 px-3 py-1.5 text-[11px] text-[#7A3535] text-center">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
