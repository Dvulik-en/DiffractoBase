import React, { Suspense, lazy } from 'react';
import { GoniometerAnimation } from './GoniometerAnimation';

const GlbViewerInner = lazy(() =>
  import('./GlbViewer').then((m) => ({ default: m.GlbViewer }))
);

interface Props {
  glbUrl?: string | null;
  posterUrl?: string | null;
  title?: string;
}

export const LazyGlbViewer: React.FC<Props> = (props) => (
  <Suspense
    fallback={
      <div className="w-full h-52 rounded-2xl border border-[#A3BBB5]/45 bg-[#EAEFEE]/60 flex items-center justify-center">
        <GoniometerAnimation compact caption="Подготовка 3D-движка…" />
      </div>
    }
  >
    <GlbViewerInner {...props} />
  </Suspense>
);
