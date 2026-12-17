import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pencil, Pin, Trash2, X } from 'lucide-react';
import type { Photo } from '@lp/shared';
import { fmtDate } from '@/lib/dates';
import { Badge, Button } from '@/components/ui';
import { categoryMeta } from './photoMeta';

/** Full-screen photo viewer with keyboard navigation (← → Esc). */
export function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  onEdit,
  onDelete,
}: {
  photos: Photo[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  onEdit?: (p: Photo) => void;
  onDelete?: (p: Photo) => void;
}) {
  const photo = index !== null ? photos[index] : undefined;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && index < photos.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, photos.length, onClose, onIndex]);
  // Focus Close only when the lightbox opens, not on every parent re-render.
  const isOpen = index !== null;
  useEffect(() => {
    if (isOpen) closeRef.current?.focus();
  }, [isOpen]);

  return createPortal(
    <AnimatePresence>
      {photo && index !== null && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={photo.caption ?? 'Photo'}
          className="fixed inset-0 z-[70] flex flex-col bg-black/90 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="flex items-center justify-between gap-2 p-3 text-white">
            <span className="text-sm opacity-80">
              {index + 1} / {photos.length}
            </span>
            <div className="flex items-center gap-1">
              {onEdit && (
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={() => onEdit(photo)} aria-label="Edit photo">
                  <Pencil className="h-5 w-5" />
                </Button>
              )}
              {onDelete && (
                <Button variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={() => onDelete(photo)} aria-label="Delete photo">
                  <Trash2 className="h-5 w-5" />
                </Button>
              )}
              <Button ref={closeRef} variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={onClose} aria-label="Close viewer">
                <X className="h-6 w-6" />
              </Button>
            </div>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={onClose}>
            <AnimatePresence mode="wait">
              <motion.img
                key={photo.id}
                src={photo.url}
                alt={photo.caption ?? 'Photo'}
                onClick={(e) => e.stopPropagation()}
                className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
              />
            </AnimatePresence>
            {index > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(index - 1);
                }}
                className="absolute left-3 grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
                aria-label="Previous photo"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}
            {index < photos.length - 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(index + 1);
                }}
                className="absolute right-3 grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
                aria-label="Next photo"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>
          <div className="p-4 text-center text-white">
            {photo.caption && <p className="font-display text-lg font-bold">{photo.caption}</p>}
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-sm opacity-90">
              <span>{fmtDate(photo.takenOn)}</span>
              <Badge className="border-white/20 bg-white/15 text-white">
                {categoryMeta(photo.category).emoji} {categoryMeta(photo.category).label}
              </Badge>
              {photo.pinned && (
                <Badge className="border-white/20 bg-white/15 text-white">
                  <Pin className="h-3 w-3" /> Pinned
                </Badge>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
