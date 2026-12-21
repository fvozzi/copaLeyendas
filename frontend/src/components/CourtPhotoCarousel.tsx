import { useEffect, useRef, useState } from 'react';
import { resolveApiAssetUrl } from '../lib/api';
import type { CommunityCourt } from '../types';

type CourtPhotoSource = Pick<CommunityCourt, 'id' | 'name' | 'institutionName'> & {
  photos?: CommunityCourt['photos'];
};

export interface CourtPhotoSlide {
  courtId: number;
  courtName: string;
  institutionName: string;
  photoId: number;
  url: string;
  originalName: string;
  courtPhotoIndex: number;
  courtPhotoCount: number;
}

export function buildCourtPhotoSlides(courts: CourtPhotoSource[]): CourtPhotoSlide[] {
  return courts.flatMap((court) => (court.photos ?? []).map((photo, index) => ({
    courtId: court.id,
    courtName: court.name,
    institutionName: court.institutionName,
    photoId: photo.id,
    url: photo.url,
    originalName: photo.originalName,
    courtPhotoIndex: index + 1,
    courtPhotoCount: court.photos?.length ?? 0,
  })));
}

export function CourtPhotoCarousel({ slides, initialIndex, onClose }: { slides: CourtPhotoSlide[]; initialIndex: number; onClose: () => void }) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const touchStartX = useRef<number | null>(null);
  const slide = slides[currentIndex];
  const move = (direction: -1 | 1) => setCurrentIndex((current) => (current + direction + slides.length) % slides.length);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose, slides.length]);

  if (!slide) return null;
  const previous = slides[(currentIndex - 1 + slides.length) % slides.length];
  const next = slides[(currentIndex + 1) % slides.length];
  const handleTouchEnd = (event: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(distance) < 45) return;
    move(distance > 0 ? -1 : 1);
  };

  return <div className="court-photo-carousel-backdrop" role="dialog" aria-modal="true" aria-label={`Fotos de ${slide.courtName}`} onClick={onClose}>
    <div className="court-photo-carousel" onClick={(event) => event.stopPropagation()}>
      <header>
        <div><strong>{slide.courtName}</strong>{slide.institutionName !== slide.courtName && <span>{slide.institutionName}</span>}</div>
        <button type="button" className="court-photo-carousel-close" onClick={onClose} aria-label="Cerrar galería">×</button>
      </header>
      <div className="court-photo-carousel-stage" onTouchStart={(event) => { touchStartX.current = event.touches[0].clientX; }} onTouchEnd={handleTouchEnd}>
        <img className="court-photo-carousel-image" src={resolveApiAssetUrl(slide.url) ?? undefined} alt={`${slide.courtName}, foto ${slide.courtPhotoIndex} de ${slide.courtPhotoCount}`} decoding="async" draggable={false} />
      </div>
      <footer>
        <p><strong>{slide.courtPhotoIndex} de {slide.courtPhotoCount}</strong> en esta cancha · {currentIndex + 1} de {slides.length} en el listado</p>
        <div className="court-photo-carousel-controls">
          <button type="button" onClick={() => move(-1)} aria-label={`Foto anterior${previous?.courtId !== slide.courtId ? `, ${previous?.courtName}` : ''}`}>← <span>{previous?.courtId !== slide.courtId ? 'Cancha anterior' : 'Anterior'}</span></button>
          <span className="court-photo-carousel-hint">Deslizá para recorrer las fotos</span>
          <button type="button" onClick={() => move(1)} aria-label={`Foto siguiente${next?.courtId !== slide.courtId ? `, ${next?.courtName}` : ''}`}><span>{next?.courtId !== slide.courtId ? 'Siguiente cancha' : 'Siguiente'}</span> →</button>
        </div>
      </footer>
    </div>
  </div>;
}
