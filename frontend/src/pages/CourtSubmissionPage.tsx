import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { CourtMap } from '../components/CourtMap';
import { createPublicCourt, getAdminCommunityCourt, getPublicCourts, resolveApiAssetUrl, searchCommunityCourtLocation, updateAdminCommunityCourt } from '../lib/api';
import { communityCourtInstitutionNameLabels, communityCourtOrganizationLabels, communityCourtTypeLabels, courtColorLabels, frontisFinishLabels, frontonBackLabels, frontonTamburLabels, frontonWallLabels, pelotaCountries, pelotaCountryGeocodingCode, shareMaterialLabels } from '../lib/court-directory';
import { useAuth } from '../lib/auth';
import type { AdminCommunityCourt, CommunityCourt, CommunityCourtColor, CommunityCourtOrganizationType, CommunityCourtType, CommunityFrontisFinish, FrontonBackType, FrontonTambur, FrontonWallOrientation, TrinquetShareMaterial } from '../types';

type SimplePlayerGender = 'MALE' | 'FEMALE';
export const COURT_HISTORY_MAX_LENGTH = 20_000;
const playerAgeBands = [
  { label: 'Entre 0 y 20', minAge: 0, maxAge: 20 },
  { label: 'Entre 20 y 60', minAge: 20, maxAge: 60 },
  { label: 'Entre 60 y 100', minAge: 60, maxAge: 100 },
] as const;
const emptyPlayerCounts = (): Record<SimplePlayerGender, string[]> => ({ MALE: ['', '', ''], FEMALE: ['', '', ''] });
const emptyCourtForm = () => ({
  name: '', organizationType: 'CLUB' as CommunityCourtOrganizationType, institutionName: '', country: 'Argentina', province: '', locality: '', address: '', lengthMeters: '', widthMeters: '',
  frontisFinish: 'TRADITIONAL' as CommunityFrontisFinish, courtColor: 'WHITE' as CommunityCourtColor, history: '', inaugurationDate: '',
  contactName: '', contactPhone: '', contactEmail: '', contactUrl: '', contactInstagram: '', hasSchool: false, hasCourtKeeper: false, currentlyInUse: true, needsReview: false, locationConfirmed: true,
  courtType: 'TRINQUET' as CommunityCourtType, trinquetShareMaterial: 'WOOD' as TrinquetShareMaterial, trinquetShareMaterialOther: '',
  frontonWallOrientation: 'LEFT_LONG' as FrontonWallOrientation, frontonTambur: 'NONE' as FrontonTambur, frontonHasCacerola: false,
  frontonBackType: 'REBOUND' as FrontonBackType, frontonReboundMaterial: '',
});

export function CourtSubmissionPage({ editCourtId }: { editCourtId?: number } = {}) {
  const [form, setForm] = useState(emptyCourtForm);
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [playerCounts, setPlayerCounts] = useState(emptyPlayerCounts);
  const [photos, setPhotos] = useState<File[]>([]);
  const [crest, setCrest] = useState<File | null>(null);
  const [existingCrestUrl, setExistingCrestUrl] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [historyWasTruncated, setHistoryWasTruncated] = useState(false);
  const [saveAdjustments, setSaveAdjustments] = useState<string[]>([]);
  const [validationFields, setValidationFields] = useState<string[]>([]);
  const [invalidSections, setInvalidSections] = useState<string[]>([]);
  const [created, setCreated] = useState<CommunityCourt | null>(null);
  const [active, setActive] = useState(true);
  const [existingPhotos, setExistingPhotos] = useState<CommunityCourt['photos']>([]);
  const [loadingCourt, setLoadingCourt] = useState(Boolean(editCourtId));
  const [directoryCourts, setDirectoryCourts] = useState<CommunityCourt[]>([]);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const photoPreviews = useMemo(() => photos.map((file) => ({ file, url: URL.createObjectURL(file) })), [photos]);
  const crestPreview = useMemo(() => crest ? URL.createObjectURL(crest) : null, [crest]);
  const similarCourts = useMemo(() => findSimilarCommunityCourts(directoryCourts, form.name, form.institutionName, editCourtId), [directoryCourts, form.name, form.institutionName, editCourtId]);

  useEffect(() => () => photoPreviews.forEach(({ url }) => URL.revokeObjectURL(url)), [photoPreviews]);
  useEffect(() => () => { if (crestPreview) URL.revokeObjectURL(crestPreview); }, [crestPreview]);
  useEffect(() => { getPublicCourts().then(setDirectoryCourts).catch(() => undefined); }, []);
  useEffect(() => {
    if (!editCourtId) return;
    setLoadingCourt(true); setError(null);
    getAdminCommunityCourt(editCourtId).then((court) => {
      setForm(formFromCourt(court)); setPosition({ latitude: court.latitude, longitude: court.longitude });
      setPlayerCounts(playerCountsFromCourt(court)); setExistingPhotos(court.photos); setExistingCrestUrl(court.crestUrl); setActive(court.active);
    }).catch((reason: Error) => setError(reason.message)).finally(() => setLoadingCourt(false));
  }, [editCourtId]);

  const change = (field: keyof typeof form, value: string) => setForm((current) => ({ ...current, [field]: value }));
  const changePlayerCount = (gender: SimplePlayerGender, bandIndex: number, value: string) => {
    setPlayerCounts((current) => ({ ...current, [gender]: current[gender].map((count, index) => index === bandIndex ? value : count) }));
    setInvalidSections((current) => current.filter((section) => section !== 'players'));
  };
  const choosePhotos = (files: FileList | null) => {
    const selected = Array.from(files ?? []);
    const accepted = selected.filter((file) => file.size <= 8 * 1024 * 1024 && ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(file.type)).slice(0, 6);
    const ignored = selected.length - accepted.length;
    setError(null); setPhotos(accepted);
    setNotice(ignored > 0 ? `Sumamos ${accepted.length} foto${accepted.length === 1 ? '' : 's'} y omitimos ${ignored} porque superaban el límite, el formato permitido o la cantidad máxima.` : null);
  };
  const chooseCrest = (files: FileList | null) => {
    const selected = files?.[0] ?? null;
    if (!selected) { setCrest(null); return; }
    if (selected.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) { setCrest(null); setError(null); setNotice('El escudo no se pudo usar por su tamaño o formato. La cancha se guardará igualmente sin escudo.'); return; }
    setError(null); setNotice(null); setCrest(selected);
  };

  const searchLocation = async () => {
    const query = [form.address, form.locality, form.province, form.country].filter(Boolean).join(', ');
    if (!form.locality.trim() || !form.province.trim()) { setError('Completá localidad y provincia/departamento para buscar la ubicación.'); return; }
    setLocating(true); setError(null);
    try {
      const countryCode = pelotaCountryGeocodingCode(form.country);
      const result = await searchCommunityCourtLocation({ query, countryCode });
      setPosition({ latitude: result.latitude, longitude: result.longitude }); setForm((current) => ({ ...current, locationConfirmed: false }));
      setInvalidSections((current) => current.filter((section) => section !== 'location'));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo ubicar la cancha.'); }
    finally { setLocating(false); }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) { setError('Este dispositivo no permite obtener la ubicación.'); return; }
    setLocating(true); setError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setPosition({ latitude: roundCoordinate(coords.latitude), longitude: roundCoordinate(coords.longitude) }); setForm((current) => ({ ...current, locationConfirmed: true })); setInvalidSections((current) => current.filter((section) => section !== 'location')); setLocating(false); },
      () => { setError('No pudimos obtener tu ubicación. Podés marcarla manualmente en el mapa.'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(null); setValidationFields([]); setInvalidSections([]);
    const enteredCounts = playerAgeBands.flatMap((band, bandIndex) => (['MALE', 'FEMALE'] as const).map((gender) => ({
      gender, minAge: band.minAge, maxAge: band.maxAge, playerCount: Number(playerCounts[gender][bandIndex]), rawValue: playerCounts[gender][bandIndex],
    })));
    const parsedGroups = enteredCounts.filter((group) => group.playerCount > 0).map(({ gender, minAge, maxAge, playerCount }) => ({ gender, minAge, maxAge, playerCount }));
    const enteredName = form.name.trim() || form.institutionName.trim() || (form.locality.trim() ? `Cancha de ${form.locality.trim()}` : '');
    const resolvedName = enteredName.length === 1 ? `Cancha ${enteredName}` : enteredName;
    const enteredInstitutionName = form.institutionName.trim();
    const resolvedInstitutionName = enteredInstitutionName.length >= 2 ? enteredInstitutionName : resolvedName;
    const resolvedLocality = form.locality.trim();
    const fieldLabels: string[] = [];
    if (!resolvedName) fieldLabels.push('Nombre de la cancha');
    if (!resolvedLocality) fieldLabels.push('Localidad');
    if (fieldLabels.length) {
      setValidationFields(fieldLabels);
      setError('Nos falta la localidad o algún nombre para poder identificar la cancha. El resto de los datos puede quedar vacío.');
      window.requestAnimationFrame(() => { errorSummaryRef.current?.focus(); errorSummaryRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); });
      return;
    }
    setSaving(true);
    try {
      let resolvedPosition = position;
      let resolvedLocationConfirmed = form.locationConfirmed;
      if (!resolvedPosition) {
        setNotice('Estamos ubicando automáticamente la localidad para poder guardar la cancha...');
        const query = [form.address, resolvedLocality, form.province, form.country].filter(Boolean).join(', ');
        const countryCode = pelotaCountryGeocodingCode(form.country);
        const location = await searchCommunityCourtLocation({ query, countryCode });
        resolvedPosition = { latitude: location.latitude, longitude: location.longitude };
        resolvedLocationConfirmed = false;
        setPosition(resolvedPosition);
      }
      const adjustments: string[] = [];
      const contactEmail = optionalEmail(form.contactEmail);
      const contactUrl = optionalWebsite(form.contactUrl);
      const contactInstagram = optionalInstagram(form.contactInstagram);
      const lengthMeters = optionalMeasurement(form.lengthMeters);
      const widthMeters = optionalMeasurement(form.widthMeters);
      if (historyWasTruncated) adjustments.push(`La historia se guardó hasta el límite de ${COURT_HISTORY_MAX_LENGTH.toLocaleString('es-AR')} caracteres.`);
      if (form.contactEmail.trim() && !contactEmail) adjustments.push('Se omitió el correo porque no tenía un formato válido.');
      if (form.contactUrl.trim() && !contactUrl) adjustments.push('Se omitió la web porque no tenía un formato válido.');
      if (form.contactInstagram.trim() && !contactInstagram) adjustments.push('Se omitió Instagram porque no pudimos reconocer el usuario.');
      if (form.lengthMeters !== '' && lengthMeters === null) adjustments.push('Se omitió el largo porque estaba fuera del rango permitido.');
      if (form.widthMeters !== '' && widthMeters === null) adjustments.push('Se omitió el ancho porque estaba fuera del rango permitido.');
      if (!parsedGroups.length) adjustments.push('La cantidad de jugadores/as quedó sin informar.');
      const payload = {
        name: resolvedName.slice(0, 140), organizationType: form.organizationType, institutionName: resolvedInstitutionName.slice(0, 160), country: form.country, province: form.province.trim().slice(0, 120) || 'Sin informar', locality: resolvedLocality.slice(0, 120), address: form.address.trim().slice(0, 220) || null,
        courtType: form.courtType,
        frontisFinish: form.frontisFinish,
        courtColor: form.courtColor,
        history: form.history.trim().slice(0, COURT_HISTORY_MAX_LENGTH) || null,
        inaugurationDate: validDate(form.inaugurationDate) ? form.inaugurationDate : null,
        contactName: form.contactName.trim().slice(0, 120) || null,
        contactPhone: form.contactPhone.trim().slice(0, 40) || null,
        contactEmail,
        contactUrl,
        contactInstagram,
        hasSchool: form.hasSchool,
        hasCourtKeeper: form.hasCourtKeeper,
        currentlyInUse: form.currentlyInUse,
        needsReview: form.needsReview,
        trinquetShareMaterial: form.courtType === 'TRINQUET' ? form.trinquetShareMaterial : null,
        trinquetShareMaterialOther: form.courtType === 'TRINQUET' && form.trinquetShareMaterial === 'OTHER' ? form.trinquetShareMaterialOther.trim().slice(0, 100) || null : null,
        frontonWallOrientation: form.courtType === 'FRONTON' ? form.frontonWallOrientation : null,
        frontonTambur: form.courtType === 'FRONTON' ? form.frontonTambur : null,
        frontonHasCacerola: form.courtType === 'FRONTON' ? form.frontonHasCacerola : null,
        frontonBackType: form.courtType === 'FRONTON' ? form.frontonBackType : null,
        frontonReboundMaterial: form.courtType === 'FRONTON' && form.frontonBackType === 'REBOUND' ? form.frontonReboundMaterial.trim().slice(0, 100) || null : null,
        latitude: resolvedPosition.latitude, longitude: resolvedPosition.longitude, locationConfirmed: resolvedLocationConfirmed,
        lengthMeters, widthMeters,
        playerGroups: parsedGroups,
      };
      setSaveAdjustments(adjustments); setNotice(null);
      setCreated(editCourtId ? await updateAdminCommunityCourt(editCourtId, payload, active, photos, crest) : await createPublicCourt(payload, photos, crest));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (reason) { setNotice(null); setError(reason instanceof Error ? reason.message : 'No se pudo guardar la cancha.'); }
    finally { setSaving(false); }
  };

  if (loadingCourt) return <div className="inline-state">Cargando cancha...</div>;
  if (created) return <section className="content-band"><div className="registration-success court-submission-success"><p className="eyebrow">{editCourtId ? 'Cancha actualizada' : 'Cancha publicada'}</p><h1>{created.name} {editCourtId ? 'quedó actualizada' : 'ya forma parte del mapa'}</h1><p>{editCourtId ? 'Los cambios ya están disponibles en el directorio.' : 'Gracias por ayudar a construir el directorio de la comunidad pelotari.'}</p>{saveAdjustments.length > 0 && <div className="court-save-adjustments"><strong>La cancha se guardó correctamente.</strong><span>Acomodamos estos datos opcionales:</span><ul>{saveAdjustments.map((adjustment) => <li key={adjustment}>{adjustment}</li>)}</ul></div>}<div className="form-actions"><Link to={editCourtId ? '/app/directorio-canchas' : '/canchas'} className="primary-button">{editCourtId ? 'Volver al directorio' : 'Ver todas las canchas'}</Link>{!editCourtId && <button type="button" className="secondary-button" onClick={() => { setCreated(null); setForm(emptyCourtForm()); setPosition(null); setPlayerCounts(emptyPlayerCounts()); setPhotos([]); setCrest(null); setExistingCrestUrl(null); setSaveAdjustments([]); setHistoryWasTruncated(false); }}>Cargar otra cancha</button>}</div></div></section>;

  return <section className="content-band court-submission-page">
    <header className="court-submission-heading"><div><p className="eyebrow">Directorio comunitario</p><h1>{editCourtId ? 'Editar cancha' : 'Sumá tu cancha al mapa'}</h1><p>Completá los datos y marcá la ubicación exacta. Las medidas son opcionales.</p></div><Link to={editCourtId ? '/app/directorio-canchas' : '/canchas'} className="inline-link">← {editCourtId ? 'Volver al directorio' : 'Volver al mapa'}</Link></header>
    <form className={`court-submission-form${validationFields.length || invalidSections.length ? ' has-validation-errors' : ''}`} onSubmit={submit} noValidate>
      {error && <div className="court-form-error-summary court-form-wide" role="alert" tabIndex={-1} ref={errorSummaryRef}>
        <strong>No pudimos guardar la cancha</strong><p>{error}</p>
        {validationFields.length > 0 && <><span>Falta revisar:</span><ul>{validationFields.map((field) => <li key={field}>{field}</li>)}</ul></>}
      </div>}
      {notice && <div className="court-form-notice court-form-wide" role="status">{notice}</div>}
      <section className="court-form-card"><div className="section-heading"><div><p className="eyebrow">1 · Identificación</p><h2>Datos de la cancha</h2></div></div>
        <div className="court-form-grid"><label>Nombre de la cancha<input name="name" value={form.name} onChange={(event) => change('name', event.target.value)} minLength={2} maxLength={140} pattern=".*\S.*" required /></label>
          <label>Tipo de institución<select name="organizationType" value={form.organizationType} onChange={(event) => change('organizationType', event.target.value)}>{Object.entries(communityCourtOrganizationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>{communityCourtInstitutionNameLabels[form.organizationType]}<input name="institutionName" value={form.institutionName} onChange={(event) => change('institutionName', event.target.value)} minLength={2} maxLength={160} pattern=".*\S.*" required /></label>
          {similarCourts.length > 0 && <aside className="court-duplicate-warning court-form-wide" role="status">
            <div><strong>Encontramos canchas con nombres parecidos</strong><p>Revisá si alguna ya es la que querés cargar. Es solo una advertencia: podés continuar y publicar igualmente.</p></div>
            <ul>{similarCourts.map((court) => <li key={court.id}><strong>{court.name}</strong><span>{court.institutionName !== court.name ? `${court.institutionName} · ` : ''}{court.locality}, {court.province}</span></li>)}</ul>
            <Link to="/canchas" target="_blank" rel="noreferrer">Abrir el directorio ↗</Link>
          </aside>}
          <div className="court-crest-field court-form-wide">
            <div>{(crestPreview || existingCrestUrl) ? <img src={crestPreview ?? resolveApiAssetUrl(existingCrestUrl) ?? undefined} alt={crest ? 'Vista previa del nuevo escudo' : 'Escudo actual de la institución'} /> : <span aria-hidden="true">Sin escudo</span>}</div>
            <label>Escudo del club o institución <span>(opcional)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseCrest(event.target.files)} /><small>JPG, PNG o WebP de hasta 5 MB. Se mostrará junto al nombre.</small></label>
            {crest && <button type="button" className="danger-link" onClick={() => setCrest(null)}>Quitar nuevo escudo</button>}
          </div>
          <label>Tipo de cancha<select value={form.courtType} onChange={(event) => change('courtType', event.target.value)}>{Object.entries(communityCourtTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>País<select name="country" value={form.country} onChange={(event) => change('country', event.target.value)} required>{pelotaCountries.map((country) => <option key={country.code} value={country.name}>{country.name}</option>)}</select></label>
          <label>Provincia / departamento / estado <span>(opcional)</span><input name="province" value={form.province} onChange={(event) => change('province', event.target.value)} maxLength={120} /></label>
          <label>Localidad<input name="locality" value={form.locality} onChange={(event) => change('locality', event.target.value)} minLength={2} maxLength={120} pattern=".*\S.*" required /></label>
          <label>Dirección o referencia <span>(opcional)</span><input value={form.address} onChange={(event) => change('address', event.target.value)} /></label>
          <label>Tipo de frontis<select value={form.frontisFinish} onChange={(event) => change('frontisFinish', event.target.value)}>{Object.entries(frontisFinishLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Color<select value={form.courtColor} onChange={(event) => change('courtColor', event.target.value)}>{Object.entries(courtColorLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Fecha de inauguración <span>(opcional)</span><input type="date" value={form.inaugurationDate} onChange={(event) => change('inaugurationDate', event.target.value)} /></label>
          <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={form.hasSchool} onChange={(event) => setForm((current) => ({ ...current, hasSchool: event.target.checked }))} /><span>Cuenta con escuelita</span></label>
          <label>Largo en metros <span>(opcional)</span><input name="lengthMeters" type="number" min="1" max="200" step="0.01" value={form.lengthMeters} onChange={(event) => change('lengthMeters', event.target.value)} /></label>
          <label>Ancho en metros <span>(opcional)</span><input name="widthMeters" type="number" min="1" max="200" step="0.01" value={form.widthMeters} onChange={(event) => change('widthMeters', event.target.value)} /></label>
          <label className="court-form-wide">Historia de la cancha <span>(opcional)</span><textarea rows={8} maxLength={COURT_HISTORY_MAX_LENGTH} value={form.history} onPaste={(event) => { if (form.history.length + event.clipboardData.getData('text').length > COURT_HISTORY_MAX_LENGTH) setHistoryWasTruncated(true); }} onChange={(event) => { const value = event.target.value; setHistoryWasTruncated((current) => current || value.length > COURT_HISTORY_MAX_LENGTH); change('history', value.slice(0, COURT_HISTORY_MAX_LENGTH)); }} placeholder="Contanos cuándo nació, quiénes la impulsaron o algún hecho importante de su historia." /><small>{form.history.length.toLocaleString('es-AR')} / {COURT_HISTORY_MAX_LENGTH.toLocaleString('es-AR')} caracteres{historyWasTruncated ? ' · El texto excedente fue recortado.' : ''}</small></label>
          <fieldset className="court-contact-fields court-form-wide"><legend>Datos de contacto <span>(opcionales y públicos)</span></legend>
            <label>Nombre o institución<input maxLength={120} value={form.contactName} onChange={(event) => change('contactName', event.target.value)} /></label>
            <label>Teléfono / WhatsApp<input type="tel" maxLength={40} value={form.contactPhone} onChange={(event) => change('contactPhone', event.target.value)} placeholder="Ej. +54 9 11 1234-5678" /></label>
            <label>Correo electrónico<input name="contactEmail" type="email" maxLength={160} value={form.contactEmail} onChange={(event) => change('contactEmail', event.target.value)} /></label>
            <label>Web<input name="contactUrl" type="text" inputMode="url" maxLength={300} value={form.contactUrl} onChange={(event) => change('contactUrl', event.target.value)} placeholder="Ej. club.com.ar" autoCapitalize="none" spellCheck={false} /></label>
            <label>Instagram<input name="contactInstagram" type="text" maxLength={300} value={form.contactInstagram} onChange={(event) => change('contactInstagram', event.target.value)} placeholder="Ej. @club" autoCapitalize="none" spellCheck={false} /></label>
            <label className="checkbox-row court-feature-checkbox court-contact-keeper"><input type="checkbox" checked={form.hasCourtKeeper} onChange={(event) => setForm((current) => ({ ...current, hasCourtKeeper: event.target.checked }))} /><span>Tiene canchero</span></label>
          </fieldset>
          {form.courtType === 'TRINQUET' ? <>
            <label>Material del share<select value={form.trinquetShareMaterial} onChange={(event) => change('trinquetShareMaterial', event.target.value)}>{Object.entries(shareMaterialLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {form.trinquetShareMaterial === 'OTHER' && <label>Otro material del share <span>(opcional)</span><input name="trinquetShareMaterialOther" value={form.trinquetShareMaterialOther} onChange={(event) => change('trinquetShareMaterialOther', event.target.value)} maxLength={100} /></label>}
          </> : <>
            <label className="court-form-wide">Orientación de las paredes<select value={form.frontonWallOrientation} onChange={(event) => change('frontonWallOrientation', event.target.value)}>{Object.entries(frontonWallLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Tambur<select value={form.frontonTambur} onChange={(event) => change('frontonTambur', event.target.value)}>{Object.entries(frontonTamburLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={form.frontonHasCacerola} onChange={(event) => setForm((current) => ({ ...current, frontonHasCacerola: event.target.checked }))} /><span>Tiene cacerola</span></label>
            <label>Fondo<select value={form.frontonBackType} onChange={(event) => change('frontonBackType', event.target.value)}>{Object.entries(frontonBackLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {form.frontonBackType === 'REBOUND' && <label>Material del rebote <span>(opcional)</span><input name="frontonReboundMaterial" value={form.frontonReboundMaterial} onChange={(event) => change('frontonReboundMaterial', event.target.value)} maxLength={100} placeholder="Ej. material, madera, chapa" /></label>}
          </>}
        </div>
      </section>

      <section className="court-form-card"><div className="section-heading"><div><p className="eyebrow">2 · Fotos</p><h2>Mostrá la cancha</h2><p>Podés sumar hasta 6 fotos. Se aceptan JPG, PNG, WebP, HEIC o HEIF de hasta 8 MB cada una.</p></div></div>
        {existingPhotos.length > 0 && <div className="community-court-gallery">{existingPhotos.map((photo, index) => <a key={photo.id} href={resolveApiAssetUrl(photo.url) ?? undefined} target="_blank" rel="noreferrer"><img src={resolveApiAssetUrl(photo.url) ?? undefined} alt={`Foto actual ${index + 1}`} /></a>)}</div>}
        <label className="court-photo-picker">Agregar fotos <span>(opcional)</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple onChange={(event) => choosePhotos(event.target.files)} /></label>
        {photoPreviews.length > 0 && <div className="court-photo-previews">{photoPreviews.map(({ file, url }, index) => <figure key={`${file.name}-${file.lastModified}`}><img src={url} alt={`Vista previa ${index + 1} de la cancha`} /><figcaption><span>{file.name}</span><button type="button" className="danger-link" onClick={() => setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))}>Quitar</button></figcaption></figure>)}</div>}
      </section>

      <section className={`court-form-card${invalidSections.includes('location') ? ' court-form-section-error' : ''}`}><div className="section-heading"><div><p className="eyebrow">3 · Ubicación</p><h2>Marcá el punto exacto</h2><p>Buscá la localidad y después tocá el lugar preciso dentro del mapa.</p></div></div>
        <div className="court-location-actions"><button type="button" className="secondary-button" onClick={() => void searchLocation()} disabled={locating}>{locating ? 'Buscando...' : 'Buscar localidad'}</button><button type="button" className="secondary-button" onClick={useMyLocation} disabled={locating}>Usar mi ubicación</button>{position && <span>{position.latitude.toFixed(6)}, {position.longitude.toFixed(6)}</span>}<small>Búsqueda y mapa provistos por OpenStreetMap.</small></div>
        <CourtMap position={position} onPositionChange={(nextPosition) => { setPosition(nextPosition); setForm((current) => ({ ...current, locationConfirmed: true })); setInvalidSections((current) => current.filter((section) => section !== 'location')); }} className="court-picker-map" />
        <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={form.locationConfirmed} onChange={(event) => setForm((current) => ({ ...current, locationConfirmed: event.target.checked }))} /><span>Dirección y ubicación confirmadas</span></label>
      </section>

      <section className={`court-form-card${invalidSections.includes('players') ? ' court-form-section-error' : ''}`}><div className="section-heading"><div><p className="eyebrow">4 · Comunidad</p><h2>Cantidad de jugadores/as</h2><p>Es opcional. Completá los casilleros que conozcas o dejá todos vacíos.</p></div></div>
        <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={form.currentlyInUse} onChange={(event) => setForm((current) => ({ ...current, currentlyInUse: event.target.checked }))} /><span>Cancha actualmente en uso</span></label>
        {editCourtId && <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={form.needsReview} onChange={(event) => setForm((current) => ({ ...current, needsReview: event.target.checked }))} /><span>La ficha requiere revisión</span></label>}
        <div className="court-player-matrix"><table><thead><tr><th scope="col">Edad</th><th scope="col">Hombres</th><th scope="col">Mujeres</th></tr></thead><tbody>{playerAgeBands.map((band, bandIndex) => <tr key={band.label}><th scope="row">{band.label}</th>{(['MALE', 'FEMALE'] as const).map((gender) => <td key={gender}><input aria-label={`${gender === 'MALE' ? 'Hombres' : 'Mujeres'}, ${band.label.toLocaleLowerCase('es')}`} type="number" inputMode="numeric" min="0" max="100000" step="1" placeholder="0" value={playerCounts[gender][bandIndex]} onChange={(event) => changePlayerCount(gender, bandIndex, event.target.value)} /></td>)}</tr>)}</tbody></table></div>
      </section>
      {editCourtId && <label className="checkbox-row court-feature-checkbox"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /><span>Cancha visible en el directorio público</span></label>}
      <div className="court-form-submit"><p>{editCourtId ? 'Los cambios se aplicarán al directorio público.' : 'Al enviar, la cancha quedará visible en el directorio público.'}</p><button className="primary-button" disabled={saving}>{saving ? 'Guardando...' : editCourtId ? 'Guardar cambios' : 'Publicar cancha'}</button></div>
    </form>
  </section>;
}

export function AdminCommunityCourtEditorPage() {
  const { id } = useParams();
  const { user } = useAuth();
  if (user?.role !== 'DIRECTOR') return <Navigate to="/app" replace />;
  return <CourtSubmissionPage editCourtId={Number(id)} />;
}

function formFromCourt(court: AdminCommunityCourt) {
  return {
    name: court.name, organizationType: court.organizationType ?? 'OTHER', institutionName: court.institutionName ?? court.name, country: court.country, province: court.province, locality: court.locality,
    address: court.address ?? '', lengthMeters: court.lengthMeters === null ? '' : String(court.lengthMeters), widthMeters: court.widthMeters === null ? '' : String(court.widthMeters),
    frontisFinish: court.frontisFinish ?? 'TRADITIONAL', courtColor: court.courtColor ?? 'WHITE', history: court.history ?? '', inaugurationDate: court.inaugurationDate ?? '',
    contactName: court.contactName ?? '', contactPhone: court.contactPhone ?? '', contactEmail: court.contactEmail ?? '', contactUrl: court.contactUrl ?? '', contactInstagram: court.contactInstagram ?? '',
    hasSchool: court.hasSchool, hasCourtKeeper: court.hasCourtKeeper, currentlyInUse: court.currentlyInUse, needsReview: court.needsReview ?? false, locationConfirmed: court.locationConfirmed, courtType: court.courtType ?? 'TRINQUET',
    trinquetShareMaterial: court.trinquetShareMaterial ?? 'WOOD', trinquetShareMaterialOther: court.trinquetShareMaterialOther ?? '',
    frontonWallOrientation: court.frontonWallOrientation ?? 'LEFT_LONG', frontonTambur: court.frontonTambur ?? 'NONE', frontonHasCacerola: court.frontonHasCacerola ?? false,
    frontonBackType: court.frontonBackType ?? 'REBOUND', frontonReboundMaterial: court.frontonReboundMaterial ?? '',
  } as ReturnType<typeof emptyCourtForm>;
}

function playerCountsFromCourt(court: AdminCommunityCourt) {
  const counts = emptyPlayerCounts();
  for (const group of court.playerGroups) {
    if (group.gender !== 'MALE' && group.gender !== 'FEMALE') continue;
    const index = playerAgeBands.findIndex((band) => band.minAge === group.minAge && band.maxAge === group.maxAge);
    if (index >= 0) counts[group.gender][index] = String(group.playerCount);
  }
  return counts;
}

function roundCoordinate(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function optionalEmail(value: string) {
  const entered = value.trim().slice(0, 160);
  return entered && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entered) ? entered.toLocaleLowerCase('en') : null;
}

function optionalWebsite(value: string) {
  const entered = value.trim().slice(0, 300);
  if (!entered) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(entered) ? entered : `https://${entered}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : null;
  } catch { return null; }
}

function optionalInstagram(value: string) {
  const entered = value.trim().slice(0, 300);
  if (!entered) return null;
  let username = entered.replace(/^@/, '');
  if (/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i.test(username)) {
    try { username = new URL(/^https?:\/\//i.test(username) ? username : `https://${username}`).pathname.split('/').filter(Boolean)[0] ?? ''; }
    catch { return null; }
  }
  return /^[a-zA-Z0-9._]{1,30}$/.test(username) ? `https://www.instagram.com/${username}/` : null;
}

function optionalMeasurement(value: string) {
  if (!value.trim()) return null;
  const measurement = Number(value);
  return Number.isFinite(measurement) && measurement >= 1 && measurement <= 200 ? measurement : null;
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function findSimilarCommunityCourts(courts: CommunityCourt[], courtName: string, institutionName: string, excludedId?: number) {
  const candidates = [courtName, institutionName].map(normalizeCourtName).filter((value) => value.length >= 4);
  if (!candidates.length) return [];
  return courts.filter((court) => court.id !== excludedId).map((court) => {
    const existingNames = [court.name, court.institutionName].map(normalizeCourtName).filter(Boolean);
    const score = Math.max(...candidates.flatMap((candidate) => existingNames.map((existing) => nameSimilarity(candidate, existing))));
    return { court, score };
  }).filter(({ score }) => score >= 0.68).sort((left, right) => right.score - left.score).slice(0, 4).map(({ court }) => court);
}

function normalizeCourtName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, ' ').trim();
}

function nameSimilarity(left: string, right: string) {
  if (left === right) return 1;
  if (Math.min(left.length, right.length) >= 5 && (left.includes(right) || right.includes(left))) return 0.9;
  const editScore = 1 - levenshteinDistance(left, right) / Math.max(left.length, right.length);
  const ignoredTokens = ['club', 'cancha', 'fronton', 'trinquete'];
  const leftTokens = new Set(left.split(' ').filter((token) => token.length > 2 && !ignoredTokens.includes(token)));
  const rightTokens = new Set(right.split(' ').filter((token) => token.length > 2 && !ignoredTokens.includes(token)));
  const commonTokens = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const tokenScore = commonTokens / Math.max(new Set([...leftTokens, ...rightTokens]).size, 1);
  return Math.max(editScore, tokenScore);
}

function levenshteinDistance(left: string, right: string) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = Math.min(current[rightIndex - 1] + 1, previous[rightIndex] + 1, previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
}
