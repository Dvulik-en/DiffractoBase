import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { documentsApi } from '../api/endpoints';
import { getErrorMessage } from '../utils/format';
import { CloseIcon, DownloadIcon, RefreshIcon } from './ui/Icons';
import { GoniometerAnimation } from './GoniometerAnimation';
import type { DeviceDocument } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

interface PdfPreviewPaneProps {
  doc: DeviceDocument;
  onClose: () => void;
}

export const PdfPreviewPane: React.FC<PdfPreviewPaneProps> = ({ doc, onClose }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportBoxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; left: number; top: number }>({
    active: false,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
  });
  const [dragging, setDragging] = useState(false);

  const isPdf =
    doc.contentType === 'application/pdf' ||
    doc.originalFileName.toLowerCase().endsWith('.pdf');
  const isImage =
    doc.contentType.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/i.test(doc.originalFileName);

  // Load file blob & parse PDF document
  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setPageNum(1);
    setNumPages(0);
    setZoom(1.0);
    setRotation(0);

    documentsApi
      .fetchBlob(doc.id)
      .then(async (blob) => {
        if (!active) return;
        const mime = isPdf ? 'application/pdf' : doc.contentType || blob.type;
        const typedBlob = new Blob([blob], { type: mime });
        currentUrl = URL.createObjectURL(typedBlob);
        setBlobUrl(currentUrl);

        if (isPdf) {
          const data = await blob.arrayBuffer();
          loadingTask = pdfjsLib.getDocument({ data });
          const loadedPdf = await loadingTask.promise;
          if (!active) {
            loadingTask.destroy();
            return;
          }
          setPdfDoc(loadedPdf);
          setNumPages(loadedPdf.numPages);
          setPageNum(1);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err, 'Не удалось загрузить файл для просмотра.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      loadingTask?.destroy();
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [doc.id, doc.contentType, isPdf]);

  // Render active PDF page onto high-DPI canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !viewportBoxRef.current) return;

    let cancelled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | null = null;

    const renderPage = async () => {
      setRendering(true);
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1, rotation });
        const containerW = Math.max(280, (viewportBoxRef.current?.clientWidth ?? 520) - 32);
        const fitScale = containerW / baseViewport.width;
        const scale = fitScale * zoom;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: scale * dpr, rotation });
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch (e) {
        if (!cancelled && (e as { name?: string })?.name !== 'RenderingCancelledException') {
          setError('Ошибка отображения страницы PDF.');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNum, zoom, rotation]);

  const handleOpenInNewTab = () => {
    if (!blobUrl) return;
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <aside className="glass-panel-strong rounded-2xl w-[460px] xl:w-[580px] shrink-0 flex flex-col overflow-hidden animate-drawer-in">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#DFDEE1] flex items-center justify-between gap-2 bg-[#FAFCFE]/90">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#3d3f40] truncate" title={doc.originalFileName}>
            {doc.originalFileName}
          </div>
          <div className="text-[10px] text-[#7d8184]">{doc.category}</div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {blobUrl && (
            <button
              type="button"
              onClick={handleOpenInNewTab}
              className="px-2.5 py-1.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-[11px] font-semibold shadow-sm btn-animated"
              title="Открыть в новой вкладке для полноэкранного просмотра"
            >
              В новой вкладке ↗
            </button>
          )}
          <button
            type="button"
            onClick={() => documentsApi.download(doc.id, doc.originalFileName)}
            className="w-8 h-8 rounded-xl glass-input flex items-center justify-center text-[#5e7e6d] hover:bg-white"
            title="Скачать файл"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-[#EAEFEE] flex items-center justify-center text-[#5a5a5a] transition-transform hover:rotate-90 duration-200"
            title="Закрыть просмотр"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Custom light Glassmorphism PDF Toolbar */}
      {isPdf && pdfDoc && numPages > 0 && (
        <div className="px-3.5 py-2 border-b border-[#DFDEE1] bg-[#EAEFEE]/65 flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Pagination */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="w-7 h-7 rounded-lg bg-white border border-[#DFDEE1] text-[#3d3f40] hover:border-[#93B1A2] disabled:opacity-40 transition"
              title="Предыдущая страница"
            >
              ‹
            </button>
            <span className="px-2 font-medium text-[#3d3f40] tabular-nums min-w-[54px] text-center">
              {pageNum} / {numPages}
            </span>
            <button
              type="button"
              disabled={pageNum >= numPages}
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              className="w-7 h-7 rounded-lg bg-white border border-[#DFDEE1] text-[#3d3f40] hover:border-[#93B1A2] disabled:opacity-40 transition"
              title="Следующая страница"
            >
              ›
            </button>
          </div>

          {/* Zoom & Rotate */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
              className="w-7 h-7 rounded-lg bg-white border border-[#DFDEE1] text-[#3d3f40] hover:border-[#93B1A2] transition"
              title="Уменьшить"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              className="px-2 h-7 rounded-lg bg-white border border-[#DFDEE1] text-[11px] font-medium text-[#5e7e6d] hover:border-[#93B1A2] tabular-nums transition"
              title="По ширине"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
              className="w-7 h-7 rounded-lg bg-white border border-[#DFDEE1] text-[#3d3f40] hover:border-[#93B1A2] transition"
              title="Увеличить"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="w-7 h-7 ml-1 rounded-lg bg-white border border-[#DFDEE1] text-[#5e7e6d] hover:border-[#93B1A2] flex items-center justify-center transition"
              title="Повернуть на 90°"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Viewport — uses mx-auto instead of justify-center so horizontal scrolling works cleanly */}
      <div
        ref={viewportBoxRef}
        onMouseDown={(e) => {
          const box = viewportBoxRef.current;
          if (!box || zoom <= 1.0) return;
          dragRef.current = {
            active: true,
            x: e.clientX,
            y: e.clientY,
            left: box.scrollLeft,
            top: box.scrollTop,
          };
          setDragging(true);
        }}
        onMouseMove={(e) => {
          const box = viewportBoxRef.current;
          if (!dragRef.current.active || !box) return;
          e.preventDefault();
          box.scrollLeft = dragRef.current.left - (e.clientX - dragRef.current.x);
          box.scrollTop = dragRef.current.top - (e.clientY - dragRef.current.y);
        }}
        onMouseUp={() => {
          dragRef.current.active = false;
          setDragging(false);
        }}
        onMouseLeave={() => {
          dragRef.current.active = false;
          setDragging(false);
        }}
        className={`flex-1 overflow-auto bg-gradient-to-br from-[#EEF2F0] to-[#E5ECE8] p-4 relative ${
          zoom > 1.0 ? (dragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
        }`}
      >
        {loading && (
          <div className="h-full flex items-center justify-center">
            <GoniometerAnimation compact caption="Загрузка документа…" />
          </div>
        )}

        {!loading && error && (
          <div className="h-full flex items-center justify-center">
            <div className="p-6 text-center text-xs text-[#7A3535] max-w-xs bg-white/90 rounded-2xl border border-[#b56565]/30">
              {error}
            </div>
          </div>
        )}

        {!loading && !error && isPdf && pdfDoc && (
          <div
            className="mx-auto w-fit shrink-0 relative rounded-2xl overflow-hidden bg-white shadow-[0_12px_36px_rgba(66,90,77,0.14)] border border-[#DFDEE1] transition-opacity duration-200"
            style={{ opacity: rendering ? 0.65 : 1 }}
          >
            <canvas ref={canvasRef} className="block" />
          </div>
        )}

        {!loading && !error && blobUrl && !isPdf && isImage && (
          <img
            src={blobUrl}
            alt={doc.originalFileName}
            className="mx-auto max-w-full rounded-2xl shadow-lg border border-[#DFDEE1] bg-white p-1"
          />
        )}

        {!loading && !error && blobUrl && !isPdf && !isImage && (
          <div className="h-full flex items-center justify-center">
            <div className="p-6 text-center space-y-3 bg-white/85 rounded-2xl border border-[#DFDEE1]">
              <div className="text-xs text-[#5a5a5a]">
                Встроенный просмотр доступен для PDF и изображений.
              </div>
              <button
                type="button"
                onClick={handleOpenInNewTab}
                className="px-4 py-2 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold btn-animated"
              >
                Открыть / скачать файл
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
