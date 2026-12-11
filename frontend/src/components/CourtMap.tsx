import L, { type LatLngExpression } from 'leaflet';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { CommunityCourt } from '../types';
import { communityCourtOrganizationLabels, communityCourtTypeLabels, frontonsNetHomepage, isFrontonsNetCourt } from '../lib/court-directory';

const southAmericaCenter: LatLngExpression = [-22, -59];
const iconCache = new Map<string, L.DivIcon>();
const locationIcon = markerIcon('LOCATION', true);

interface CourtMapProps {
  courts?: CommunityCourt[];
  position?: { latitude: number; longitude: number } | null;
  selectedCourtId?: number | null;
  onPositionChange?: (position: { latitude: number; longitude: number }) => void;
  onCourtSelect?: (court: CommunityCourt) => void;
  onCourtDetails?: (court: CommunityCourt) => void;
  className?: string;
}

export function CourtMap({ courts = [], position = null, selectedCourtId = null, onPositionChange, onCourtSelect, onCourtDetails, className = '' }: CourtMapProps) {
  const focus = position ?? (selectedCourtId ? pointFor(courts.find((court) => court.id === selectedCourtId)) : null);
  return <MapContainer className={`court-map ${className}`} center={southAmericaCenter} zoom={3} minZoom={2} maxZoom={19} scrollWheelZoom preferCanvas>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    {onPositionChange && <MapClick onChange={onPositionChange} />}
    <MapFocus position={focus} />
    {courts.length > 0 && <MapLegend />}
    {position && <Marker position={[position.latitude, position.longitude]} icon={locationIcon}><Popup>Ubicación seleccionada</Popup></Marker>}
    {courts.map((court) => <CircleMarker key={court.id} center={[court.latitude, court.longitude]} radius={court.id === selectedCourtId ? 9 : 6} pathOptions={courtMarkerStyle(court, court.id === selectedCourtId)} eventHandlers={{ click: () => onCourtSelect?.(court) }}>
      <Popup><CourtMapPopupContent court={court} onDetails={onCourtDetails} /></Popup>
    </CircleMarker>)}
  </MapContainer>;
}

export function CourtMapPopupContent({ court, onDetails }: { court: CommunityCourt; onDetails?: (court: CommunityCourt) => void }) {
  const organization = court.organizationType ? communityCourtOrganizationLabels[court.organizationType] : 'Institución';
  const courtType = court.courtType ? communityCourtTypeLabels[court.courtType] : 'Tipo sin informar';
  return <article className="court-map-popup">
    <p className="court-map-popup-meta">{organization} · {courtType}</p>
    <strong className="court-map-popup-title">{court.institutionName}</strong>
    {court.name !== court.institutionName && <span className="court-map-popup-court"><span>Cancha:</span> {court.name}</span>}
    <span>{court.locality}, {court.province}</span>
    {court.address && <small>{court.address}</small>}
    <div className="court-map-popup-badges">{court.needsReview && <span className="is-review">Requiere revisión</span>}<span className={!court.currentlyInUse ? 'is-inactive' : undefined}>{court.currentlyInUse ? 'En uso' : 'Fuera de actividad'}</span>{court.hasSchool && <span>Con escuelita</span>}</div>
    <span><strong>{court.totalPlayers}</strong> jugadores/as registrados</span>
    {isFrontonsNetCourt(court) && <span className="court-map-popup-source">Fuente: <a href={frontonsNetHomepage} target="_blank" rel="noreferrer">Frontons.net ↗</a></span>}
    <a href={`#cancha-${court.id}`} onClick={(event) => { if (!onDetails) return; event.preventDefault(); onDetails(court); }}>Ver ficha completa</a>
  </article>;
}

function MapLegend() {
  const map = useMap();
  useEffect(() => {
    const legend = new L.Control({ position: 'topright' });
    legend.onAdd = () => {
      const container = L.DomUtil.create('div', 'court-map-legend');
      container.innerHTML = `<div><span class="court-legend-icon is-trinquet">${markerDrawing('TRINQUET')}</span>Trinquete</div><div><span class="court-legend-icon is-fronton">${markerDrawing('FRONTON')}</span>Frontón</div><div><span class="court-legend-icon is-review">${markerDrawing('UNKNOWN')}</span>Requiere revisión</div><div><span class="court-legend-icon is-inactive">${markerDrawing('UNKNOWN')}</span>Fuera de actividad</div>`;
      L.DomEvent.disableClickPropagation(container);
      return container;
    };
    legend.addTo(map);
    return () => { legend.remove(); };
  }, [map]);
  return null;
}

function markerIcon(type: CommunityCourt['courtType'] | 'LOCATION', selected: boolean) {
  const normalizedType = type ?? 'UNKNOWN';
  const key = `${normalizedType}-${selected ? 'selected' : 'default'}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const icon = L.divIcon({
    className: `court-map-marker is-${normalizedType.toLocaleLowerCase('en')}${selected ? ' is-selected' : ''}`,
    html: `<span aria-hidden="true">${markerDrawing(normalizedType)}</span>`,
    iconSize: selected ? [38, 46] : [32, 40],
    iconAnchor: selected ? [19, 43] : [16, 37],
    popupAnchor: selected ? [0, -42] : [0, -36],
  });
  iconCache.set(key, icon);
  return icon;
}

export function courtMarkerStyle(court: Pick<CommunityCourt, 'courtType' | 'currentlyInUse' | 'needsReview'>, selected: boolean): L.PathOptions {
  const fillColor = court.needsReview
    ? '#d6922e'
    : !court.currentlyInUse
      ? '#7a8588'
      : court.courtType === 'TRINQUET'
        ? '#173f39'
        : court.courtType === 'FRONTON'
          ? '#cf6448'
          : '#71807d';
  return { color: '#ffffff', weight: selected ? 3 : 2, fillColor, fillOpacity: 0.92 };
}

function markerDrawing(type: NonNullable<CommunityCourt['courtType']> | 'LOCATION' | 'UNKNOWN') {
  if (type === 'TRINQUET') return '<svg viewBox="0 0 24 24" focusable="false"><path d="M7 5h10v8H7zM7 5 3.5 8.5v10L7 13m10-8 3.5 3.5v10L17 13M3.5 18.5h17M7 13h10"/></svg>';
  if (type === 'FRONTON') return '<svg viewBox="0 0 24 24" focusable="false"><path d="M5 5h13v9H5zM5 5 2.5 8v11M5 14l-2.5 5h16M5 9h13"/><circle cx="11" cy="17" r="1.2"/></svg>';
  if (type === 'LOCATION') return '<svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="3"/><path d="M12 4v3m0 10v3M4 12h3m10 0h3"/></svg>';
  return '<svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="3"/></svg>';
}

function MapClick({ onChange }: { onChange: (position: { latitude: number; longitude: number }) => void }) {
  useMapEvents({ click: (event) => onChange({ latitude: roundCoordinate(event.latlng.lat), longitude: roundCoordinate(event.latlng.lng) }) });
  return null;
}

function MapFocus({ position }: { position: { latitude: number; longitude: number } | null }) {
  const map = useMap();
  useEffect(() => { if (position) map.flyTo([position.latitude, position.longitude], Math.max(map.getZoom(), 12), { duration: 0.7 }); }, [map, position?.latitude, position?.longitude]);
  return null;
}

function pointFor(court?: CommunityCourt) {
  return court ? { latitude: court.latitude, longitude: court.longitude } : null;
}

function roundCoordinate(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}
