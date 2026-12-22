import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import shirtSizeGuideImage from '../assets/shirt-size-guide.png';
import { createPublicRegistration, getPublicRegistrationAccess, getPublicRegistrationPlayer } from '../lib/api';
import { heardAboutLabels, shirtSizeLabels } from '../lib/content';
import type {
  HeardAboutSource,
  PublicAccessGrant,
  PublicRegistrationPayload,
  PlayerSex,
  ShirtSize,
} from '../types';

const initialForm: PublicRegistrationPayload = {
  accessToken: '',
  heardAboutSource: 'INSTAGRAM',
  heardAboutOtherText: '',
  tournamentAvailabilityConfirmed: true,
  representingText: '',
  contactEmail: '',
  playerOneName: '',
  playerOneSex: 'FEMALE',
  playerOneDni: '',
  playerOneCountry: 'Argentina',
  playerOneCuil: '',
  playerOneBirthDate: '',
  playerOnePhone: '',
  playerOneInstagram: '',
  playerOneShirtSize: 'M',
  playerOneHasCommercialAgreement: false,
  playerOneCommercialAgreementDetails: '',
  playerTwoName: '',
  playerTwoSex: 'FEMALE',
  playerTwoDni: '',
  playerTwoCountry: 'Argentina',
  playerTwoCuil: '',
  playerTwoBirthDate: '',
  playerTwoPhone: '',
  playerTwoInstagram: '',
  playerTwoShirtSize: 'M',
  playerTwoHasCommercialAgreement: false,
  playerTwoCommercialAgreementDetails: '',
  playerThreeName: '',
  playerThreeSex: 'FEMALE',
  playerThreeDni: '',
  playerThreeCountry: 'Argentina',
  playerThreeCuil: '',
  playerThreeBirthDate: '',
  playerThreePhone: '',
  playerThreeInstagram: '',
  playerThreeShirtSize: 'M',
  playerThreeHasCommercialAgreement: false,
  playerThreeCommercialAgreementDetails: '',
};

type PlayerFieldPrefix = 'playerOne' | 'playerTwo' | 'playerThree';
type PlayerPhotos = Record<PlayerFieldPrefix, File | null>;
type PhotoMessages = Record<PlayerFieldPrefix, string | null>;
type FieldErrors = Record<string, string | undefined>;
type PlayerLookupState = Record<PlayerFieldPrefix, { status: 'idle' | 'loading' | 'found' | 'not-found'; cuilLocked: boolean }>;
const initialPlayerPhotos: PlayerPhotos = { playerOne: null, playerTwo: null, playerThree: null };
const initialPhotoMessages: PhotoMessages = { playerOne: null, playerTwo: null, playerThree: null };
const initialLookupState: PlayerLookupState = {
  playerOne: { status: 'idle', cuilLocked: false },
  playerTwo: { status: 'idle', cuilLocked: false },
  playerThree: { status: 'idle', cuilLocked: false },
};

export function RegistrationPage() {
  const [searchParams] = useSearchParams();
  const [tokenInput, setTokenInput] = useState('');
  const [access, setAccess] = useState<PublicAccessGrant | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [paymentProof, setPaymentProof] = useState<File | null>(null);
  const [playerPhotos, setPlayerPhotos] = useState<PlayerPhotos>(initialPlayerPhotos);
  const [photoMessages, setPhotoMessages] = useState<PhotoMessages>(initialPhotoMessages);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [playerLookups, setPlayerLookups] = useState<PlayerLookupState>(initialLookupState);
  const feePerPlayer = access?.registration?.feePerPlayer ?? 15000;
  const money = (amount: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(amount);
  const previousRosterSize = access?.registration?.coveredRosterSize ?? (access?.registration?.fields.playerThreeName?.trim() ? 3 : 2);
  const additionalPlayers = access?.registration && !access.feeWaived ? Math.max(0, (form.playerThreeName?.trim() ? 3 : 2) - previousRosterSize) : 0;

  const updateField = <K extends keyof PublicRegistrationPayload>(
    field: K,
    value: PublicRegistrationPayload[K],
  ) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  };

  const resetForm = () => {
    setAccess(null);
    setTokenInput('');
    setForm(initialForm);
    setPaymentProof(null);
    setPlayerPhotos(initialPlayerPhotos);
    setPhotoMessages(initialPhotoMessages);
    setError(null);
    setFieldErrors({});
    setPlayerLookups(initialLookupState);
  };

  const lookupPlayer = async (prefix: PlayerFieldPrefix, dni: string, token = form.accessToken) => {
    const normalizedDni = dni.trim();
    if (!token || normalizedDni.length < 6 || playerLookups[prefix].status === 'loading') return;
    setPlayerLookups((current) => ({ ...current, [prefix]: { status: 'loading', cuilLocked: false } }));
    try {
      const result = await getPublicRegistrationPlayer(token, normalizedDni);
      if (!result.found) {
        setPlayerLookups((current) => ({ ...current, [prefix]: { status: 'not-found', cuilLocked: false } }));
        return;
      }
      const player = result.player;
      setForm((current) => ({
        ...current,
        [`${prefix}Id`]: player.id,
        [`${prefix}Name`]: player.fullName,
        [`${prefix}Sex`]: player.sex,
        [`${prefix}Dni`]: player.dni,
        [`${prefix}Country`]: player.country || 'Argentina',
        [`${prefix}Cuil`]: player.cuil ?? '',
        [`${prefix}BirthDate`]: player.birthDate ?? '',
        [`${prefix}Phone`]: player.phone ?? '',
        [`${prefix}Instagram`]: player.instagram ?? '',
        [`${prefix}ShirtSize`]: player.shirtSize ?? 'M',
      }));
      setPlayerLookups((current) => ({ ...current, [prefix]: { status: 'found', cuilLocked: Boolean(player.cuil) } }));
    } catch (reason) {
      setPlayerLookups((current) => ({ ...current, [prefix]: { status: 'idle', cuilLocked: false } }));
      setError(reason instanceof Error ? reason.message : 'No se pudo buscar el/la jugador/a.');
    }
  };

  const chooseAnotherPlayer = (prefix: PlayerFieldPrefix) => {
    setForm((current) => ({
      ...current,
      [`${prefix}Id`]: undefined,
      [`${prefix}Name`]: '',
      [`${prefix}Sex`]: 'FEMALE',
      [`${prefix}Dni`]: '',
      [`${prefix}Country`]: 'Argentina',
      [`${prefix}Cuil`]: '',
      [`${prefix}BirthDate`]: '',
      [`${prefix}Phone`]: '',
      [`${prefix}Instagram`]: '',
      [`${prefix}ShirtSize`]: 'M',
    }));
    setPlayerLookups((current) => ({ ...current, [prefix]: { status: 'idle', cuilLocked: false } }));
  };

  const handlePlayerPhoto = async (player: PlayerFieldPrefix, file: File | null) => {
    if (!file) {
      setPlayerPhotos((current) => ({ ...current, [player]: null }));
      setPhotoMessages((current) => ({ ...current, [player]: null }));
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPlayerPhotos((current) => ({ ...current, [player]: null }));
      setPhotoMessages((current) => ({ ...current, [player]: 'La foto debe estar en formato JPG, PNG o WebP. Convertí las fotos HEIC antes de seleccionarlas.' }));
      return;
    }
    try {
      setPhotoMessages((current) => ({ ...current, [player]: 'Optimizando foto...' }));
      const optimized = await optimizePhoto(file);
      setPlayerPhotos((current) => ({ ...current, [player]: optimized }));
      setPhotoMessages((current) => ({ ...current, [player]: `Foto optimizada: ${formatFileSize(optimized.size)}` }));
    } catch {
      setPlayerPhotos((current) => ({ ...current, [player]: file }));
      setPhotoMessages((current) => ({ ...current, [player]: `No se pudo optimizar. Se usara el archivo original (${formatFileSize(file.size)}).` }));
    }
  };

  const validateToken = async (token: string) => {
    setLoadingAccess(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await getPublicRegistrationAccess(token.trim());

      if (!result.enabled) {
        throw new Error('Este token ya fue utilizado o fue revocado.');
      }

      setAccess(result);
      const registrationFields = result.registration?.fields;
      setForm({
        ...initialForm,
        representingText: `${result.locality.name}, ${result.locality.provinceName}`,
        ...registrationFields,
        playerOneHasCommercialAgreement: Boolean(registrationFields?.playerOneHasCommercialAgreement && registrationFields.playerOneCommercialAgreementDetails?.trim()),
        playerTwoHasCommercialAgreement: Boolean(registrationFields?.playerTwoHasCommercialAgreement && registrationFields.playerTwoCommercialAgreementDetails?.trim()),
        playerThreeHasCommercialAgreement: Boolean(registrationFields?.playerThreeHasCommercialAgreement && registrationFields.playerThreeCommercialAgreementDetails?.trim()),
        accessToken: result.token,
      });
      setPaymentProof(null);
      setPlayerPhotos(initialPlayerPhotos);
      setPhotoMessages(initialPhotoMessages);
      setPlayerLookups(initialLookupState);
      setFieldErrors({});
      const savedDnis = (['playerOne', 'playerTwo', 'playerThree'] as PlayerFieldPrefix[])
        .map((prefix) => ({ prefix, dni: String(registrationFields?.[`${prefix}Dni`] ?? '').trim() }))
        .filter((item) => item.dni.length >= 6);
      await Promise.all(savedDnis.map((item) => lookupPlayer(item.prefix, item.dni, result.token)));
    } catch (reason) {
      setAccess(null);
      setError(reason instanceof Error ? reason.message : 'No se pudo validar el token.');
    } finally {
      setLoadingAccess(false);
    }
  };

  useEffect(() => {
    const token = searchParams.get('token')?.trim();
    if (!token) return;
    setTokenInput(token);
    void validateToken(token);
  }, [searchParams]);

  const handleTokenSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await validateToken(tokenInput);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const errors = validateRegistration(form, paymentProof, !additionalPlayers && Boolean(access?.feeWaived || access?.paymentDeferredUntilConfirmed || access?.registration?.paymentProofName));
    if (additionalPlayers && !paymentProof) errors.paymentProof = 'Adjuntá un nuevo comprobante por el/la suplente agregado/a.';
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      const reasons = [...new Set(Object.values(errors).filter((message): message is string => Boolean(message)))];
      setError(`No se pudo guardar. ${reasons.join(' ')}`);
      return;
    }
    setSubmitting(true);
    setSuccessMessage(null);
    setFieldErrors({});

    try {
      const result = await createPublicRegistration({
        ...form,
        paymentProof: paymentProof ?? undefined,
        playerOnePhoto: playerPhotos.playerOne ?? undefined,
        playerTwoPhoto: playerPhotos.playerTwo ?? undefined,
        playerThreePhoto: form.playerThreeName?.trim() ? playerPhotos.playerThree ?? undefined : undefined,
        heardAboutOtherText: form.heardAboutOtherText?.trim() || undefined,
        contactEmail: form.contactEmail?.trim() || undefined,
        playerOneInstagram: form.playerOneInstagram?.trim() || undefined,
        playerOneCountry: form.playerOneCountry.trim(),
        playerOneCuil: form.playerOneCuil?.trim() || undefined,
        playerTwoInstagram: form.playerTwoInstagram?.trim() || undefined,
        playerTwoCountry: form.playerTwoCountry.trim(),
        playerTwoCuil: form.playerTwoCuil?.trim() || undefined,
        playerThreeName: form.playerThreeName?.trim() || undefined,
        playerThreeShirtSize: form.playerThreeName?.trim() ? form.playerThreeShirtSize : undefined,
        playerThreeDni: form.playerThreeDni?.trim() || undefined,
        playerThreeCountry: form.playerThreeName?.trim() ? form.playerThreeCountry?.trim() || 'Argentina' : undefined,
        playerThreeCuil: form.playerThreeName?.trim() ? form.playerThreeCuil?.trim() || undefined : undefined,
        playerThreeBirthDate: form.playerThreeBirthDate?.trim() || undefined,
        playerThreePhone: form.playerThreePhone?.trim() || undefined,
        playerThreeInstagram: form.playerThreeInstagram?.trim() || undefined,
        playerOneCommercialAgreementDetails: form.playerOneCommercialAgreementDetails?.trim() || undefined,
        playerTwoCommercialAgreementDetails: form.playerTwoCommercialAgreementDetails?.trim() || undefined,
        playerThreeCommercialAgreementDetails: form.playerThreeCommercialAgreementDetails?.trim() || undefined,
      });

      setSuccessMessage(result.message);
      resetForm();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'No se pudo enviar la inscripcion.';
      if (message.includes('413 Request Entity Too Large')) {
        setError('Los archivos seleccionados superan el limite permitido. Cada archivo debe pesar como maximo 10 MB.');
        return;
      }
      setFieldErrors(validationErrorsFromMessage(message));
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="registration-band registration-band-stacked">
      <div className="registration-copy">
        <p className="eyebrow">Inscripcion con token</p>
        <h1>Solo se registran localidades habilitadas por Direccion del Torneo</h1>
          {!access ? <p>
            Primero ingresas el token entregado por la organizacion. Si el token esta activo, se
            abre el formulario para cargar hasta 3 jugadores/as y completar la inscripcion.
          </p> : <p>Completá los datos de tu equipo para finalizar la inscripción.</p>}
          <div className="registration-contacts">
            <strong>Consultas y asesoramiento con respecto al formulario</strong>
            <p><span>Damas</span><a href="https://wa.me/5491169338065" target="_blank" rel="noreferrer">Sonia: (011) 69338065</a><a href="https://wa.me/5491137768403" target="_blank" rel="noreferrer">Mel: (011) 37768403</a></p>
            <p><span>Masculino</span><a href="https://wa.me/5491122583837" target="_blank" rel="noreferrer">Renato: +54 9 11 2258-3837</a><a href="https://wa.me/5491130276632" target="_blank" rel="noreferrer">Facundo: +54 9 11 3027-6632</a></p>
          </div>
      </div>

      {!access && !successMessage ? <form className="token-card" onSubmit={handleTokenSubmit}>
        <label>
          Token de habilitacion
          <input
            value={tokenInput}
            onChange={(event) => setTokenInput(event.target.value.toUpperCase())}
            placeholder="COPA-XXXXXXX"
            disabled={loadingAccess}
            required
          />
        </label>
        <button type="submit" className="primary-button" disabled={loadingAccess}>
          {loadingAccess ? 'Validando...' : 'Validar token'}
        </button>
      </form> : null}

      {error ? <p className="form-error">{error}</p> : null}
      {successMessage ? <div className="registration-success" role="status"><p className="eyebrow">Registro confirmado</p><h2>{successMessage}</h2><p>Recibimos los datos del equipo. La organización se comunicará si necesita información adicional.</p></div> : null}

      {access ? (
        <>
          <section className="grant-card">
            <div>
              <p className="eyebrow">Localidad habilitada</p>
              <h2>{access.locality.name}</h2>
              <p>
                {access.category.name} - {access.locality.provinceName}
              </p>
              {access.feeWaived ? <p>Inscripcion bonificada por la organizacion.</p> : null}
              {access.paymentDeferredUntilConfirmed ? <p>Ingreso a lista de espera: no hace falta comprobante ahora. El pago se solicitara si la inscripcion es confirmada.</p> : null}
            </div>
            <button type="button" className="secondary-button" onClick={resetForm}>
              Cambiar token
            </button>
          </section>

          <form className="registration-form registration-form-wide" onSubmit={handleSubmit} noValidate>
            {access.registration ? <div className="form-section span-2" role="status"><h3>Rectificar inscripción</h3><p>Dirección habilitó este enlace para corregir los datos o agregar una suplente. Conservamos los comprobantes anteriores y las fotos que no reemplaces. Si agregás una suplente en una inscripción no bonificada, debés adjuntar su comprobante de pago. Al guardar, el token vuelve a quedar usado.</p></div> : null}
            <div className="form-section span-2">
              <h3>Confirmaciones</h3>
              <label>
                Como te enteraste de este evento
                <select
                  value={form.heardAboutSource}
                  onChange={(event) =>
                    updateField('heardAboutSource', event.target.value as HeardAboutSource)
                  }
                >
                  {Object.entries(heardAboutLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <FieldError message={fieldErrors.heardAboutSource} />
              </label>
              {form.heardAboutSource === 'OTHER' ? (
                <label>
                  Otro medio
                  <input
                    value={form.heardAboutOtherText}
                    onChange={(event) => updateField('heardAboutOtherText', event.target.value)}
                  />
                  <FieldError message={fieldErrors.heardAboutOtherText} />
                </label>
              ) : null}
              <label className="checkbox-row span-2">
                <input
                  type="checkbox"
                  checked={form.tournamentAvailabilityConfirmed}
                  onChange={(event) =>
                    updateField('tournamentAvailabilityConfirmed', event.target.checked)
                  }
                />
                Confirmo disponibilidad para jugar el 21 y 22 de noviembre de 2026.
              </label>
              <FieldError message={fieldErrors.tournamentAvailabilityConfirmed} />
              <label className="span-2">
                Ciudad y/o provincia que representan
                <input
                  value={form.representingText}
                  onChange={(event) => updateField('representingText', event.target.value)}
                />
                <FieldError message={fieldErrors.representingText} />
              </label>
              <label className="span-2">
                Email de contacto
                <input
                  type="email"
                  value={form.contactEmail}
                  onChange={(event) => updateField('contactEmail', event.target.value)}
                />
                <FieldError message={fieldErrors.contactEmail} />
              </label>
            </div>

            <PlayerFields
              title="Delantero/a"
              fieldPrefix="playerOne"
              name={form.playerOneName}
              sex={form.playerOneSex}
              dni={form.playerOneDni}
              country={form.playerOneCountry}
              cuil={form.playerOneCuil ?? ''}
              birthDate={form.playerOneBirthDate}
              phone={form.playerOnePhone}
              instagram={form.playerOneInstagram ?? ''}
              shirtSize={form.playerOneShirtSize}
              required
              photo={playerPhotos.playerOne}
              existingPhotoName={access.registration?.photos.playerOne}
              photoMessage={photoMessages.playerOne}
              onPhotoChange={(file) => handlePlayerPhoto('playerOne', file)}
              hasCommercialAgreement={form.playerOneHasCommercialAgreement}
              commercialAgreementDetails={form.playerOneCommercialAgreementDetails ?? ''}
              onCommercialAgreementChange={(hasAgreement, details) => setForm((current) => ({ ...current, playerOneHasCommercialAgreement: hasAgreement, playerOneCommercialAgreementDetails: details }))}
              errors={fieldErrors}
              onChange={(field, value) => updateField(field, value)}
              lookup={playerLookups.playerOne}
              onLookup={() => lookupPlayer('playerOne', form.playerOneDni)}
              onChooseAnother={() => chooseAnotherPlayer('playerOne')}
            />

            <PlayerFields
              title="Zaguero/a"
              fieldPrefix="playerTwo"
              name={form.playerTwoName}
              sex={form.playerTwoSex}
              dni={form.playerTwoDni}
              country={form.playerTwoCountry}
              cuil={form.playerTwoCuil ?? ''}
              birthDate={form.playerTwoBirthDate}
              phone={form.playerTwoPhone}
              instagram={form.playerTwoInstagram ?? ''}
              shirtSize={form.playerTwoShirtSize}
              required
              photo={playerPhotos.playerTwo}
              existingPhotoName={access.registration?.photos.playerTwo}
              photoMessage={photoMessages.playerTwo}
              onPhotoChange={(file) => handlePlayerPhoto('playerTwo', file)}
              hasCommercialAgreement={form.playerTwoHasCommercialAgreement}
              commercialAgreementDetails={form.playerTwoCommercialAgreementDetails ?? ''}
              onCommercialAgreementChange={(hasAgreement, details) => setForm((current) => ({ ...current, playerTwoHasCommercialAgreement: hasAgreement, playerTwoCommercialAgreementDetails: details }))}
              errors={fieldErrors}
              onChange={(field, value) => updateField(field, value)}
              lookup={playerLookups.playerTwo}
              onLookup={() => lookupPlayer('playerTwo', form.playerTwoDni)}
              onChooseAnother={() => chooseAnotherPlayer('playerTwo')}
            />

            <PlayerFields
              title="Jugador/a 3 / suplente"
              optionalCaption="Si la hubiera"
              fieldPrefix="playerThree"
              name={form.playerThreeName ?? ''}
              sex={form.playerThreeSex ?? 'FEMALE'}
              dni={form.playerThreeDni ?? ''}
              country={form.playerThreeCountry ?? 'Argentina'}
              cuil={form.playerThreeCuil ?? ''}
              birthDate={form.playerThreeBirthDate ?? ''}
              phone={form.playerThreePhone ?? ''}
              instagram={form.playerThreeInstagram ?? ''}
              shirtSize={(form.playerThreeShirtSize ?? 'M') as ShirtSize}
              photo={playerPhotos.playerThree}
              existingPhotoName={access.registration?.photos.playerThree}
              photoMessage={photoMessages.playerThree}
              onPhotoChange={(file) => handlePlayerPhoto('playerThree', file)}
              hasCommercialAgreement={form.playerThreeHasCommercialAgreement ?? false}
              commercialAgreementDetails={form.playerThreeCommercialAgreementDetails ?? ''}
              onCommercialAgreementChange={(hasAgreement, details) => setForm((current) => ({ ...current, playerThreeHasCommercialAgreement: hasAgreement, playerThreeCommercialAgreementDetails: details }))}
              errors={fieldErrors}
              onChange={(field, value) => updateField(field, value)}
              lookup={playerLookups.playerThree}
              onLookup={() => lookupPlayer('playerThree', form.playerThreeDni ?? '')}
              onChooseAnother={() => chooseAnotherPlayer('playerThree')}
            />

            <div className="form-section span-2" id="guia-talles">
              <h3>Camiseta de la Copa</h3>
              <p>Al abonar la inscripcion, la organizacion entrega una camiseta oficial.</p>
              <a className="guide-link" href={shirtSizeGuideImage} target="_blank" rel="noreferrer">
                Abrir guia de talles en grande
              </a>
              <figure className="shirt-guide-figure">
                <img
                  src={shirtSizeGuideImage}
                  alt="Guia de talles de camiseta Damas para Copa Leyendas"
                />
              </figure>
            </div>

            <div className="form-section span-2">
              <h3>Inscripcion y comprobante</h3>
              <p>{money(feePerPlayer)} por cada jugador/a. 2 jugadores/as: {money(2 * feePerPlayer)}. 3 jugadores/as: {money(3 * feePerPlayer)}.</p>
              {additionalPlayers > 0 && <p role="status"><strong>Pago adicional por la suplente: {money(additionalPlayers * feePerPlayer)}.</strong> Adjuntá un nuevo comprobante. El comprobante anterior se conserva.</p>}
              {access.feeWaived ? (
                <div className="inline-state inline-state-success">
                  Esta inscripcion fue bonificada por la organizacion. No hace falta adjuntar
                  comprobante.
                </div>
              ) : access.paymentDeferredUntilConfirmed && !additionalPlayers ? (
                <div className="inline-state inline-state-success">
                  Esta inscripcion ingresa a lista de espera. El pago se solicitara al confirmarla.
                </div>
              ) : (
                <>
                  <p>
                    Transferir al alias `copaleyendas`, titular Renato Jose Meritano, Uala Bank.
                  </p>
                  <label className="span-2">
                    {additionalPlayers ? 'Nuevo comprobante de la suplente (obligatorio)' : access.registration?.paymentProofName ? `Comprobante cargado: ${access.registration.paymentProofName}. Adjuntar otro (opcional)` : 'Subir captura del comprobante de pago'}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(event) => { setPaymentProof(event.target.files?.[0] ?? null); setFieldErrors((current) => ({ ...current, paymentProof: undefined })); }}
                    />
                    <FieldError message={fieldErrors.paymentProof} />
                  </label>
                </>
              )}
            </div>

            <div className="span-2 form-actions">
              {error ? <p className="form-error registration-submit-error" role="alert">{error}</p> : null}
              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? 'Enviando...' : access.registration ? 'Guardar rectificación' : 'Enviar inscripcion'}
              </button>
            </div>
          </form>
        </>
      ) : null}
    </section>
  );
}

function PlayerFields(props: {
  existingPhotoName?: string | null;
  title: string;
  optionalCaption?: string;
  name: string;
  sex: PlayerSex;
  dni: string;
  country: string;
  cuil: string;
  birthDate: string;
  phone: string;
  instagram: string;
  shirtSize: ShirtSize;
  photo: File | null;
  photoMessage: string | null;
  hasCommercialAgreement: boolean;
  commercialAgreementDetails: string;
  required?: boolean;
  fieldPrefix: PlayerFieldPrefix;
  onPhotoChange: (file: File | null) => void | Promise<void>;
  onCommercialAgreementChange: (hasAgreement: boolean, details: string) => void;
  errors: FieldErrors;
  onChange: (field: keyof PublicRegistrationPayload, value: string) => void;
  lookup: { status: 'idle' | 'loading' | 'found' | 'not-found'; cuilLocked: boolean };
  onLookup: () => void | Promise<void>;
  onChooseAnother: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [showCamera] = useState(() => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const selectPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void props.onPhotoChange(file);
    event.target.value = '';
  };
  const isOptional = !props.required;
  const hasName = props.name.trim().length > 0;
  const shouldRequire = props.required || hasName;
  const fieldError = (suffix: string) => props.errors[`${props.fieldPrefix}${suffix}`];

  return (
    <div className="form-section span-2">
      <h3>
        {props.title}
        {props.optionalCaption ? ` (${props.optionalCaption})` : ''}
      </h3>
      {props.lookup.status === 'found' ? <div className="inline-state inline-state-success player-identity-state" role="status"><span>Jugador/a reconocido/a. Precargamos su ficha; podés actualizar sus datos.</span><button type="button" className="inline-link" onClick={props.onChooseAnother}>Elegir otra persona</button></div> : null}
      {props.lookup.status === 'not-found' ? <small className="field-hint" role="status">DNI nuevo: completá los datos para crear la ficha.</small> : null}
      <div className="player-grid">
        <label>
          DNI
          <input
            value={props.dni}
            readOnly={props.lookup.status === 'found'}
            onBlur={() => void props.onLookup()}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}Dni` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          />
          {props.lookup.status === 'loading' ? <small className="field-hint" role="status">Buscando jugador/a...</small> : null}
          <FieldError message={fieldError('Dni')} />
        </label>
        <label>
          Nombres y apellidos
          <input
            value={props.name}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}Name` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          />
          <FieldError message={fieldError('Name')} />
        </label>
        <label>
          Sexo
          <select
            value={props.sex}
            onChange={(event) => props.onChange(
              `${props.fieldPrefix}Sex` as keyof PublicRegistrationPayload,
              event.target.value,
            )}
          >
            <option value="FEMALE">Femenino</option>
            <option value="MALE">Masculino</option>
            <option value="OTHER">Otro / no binario</option>
          </select>
          <FieldError message={fieldError('Sex')} />
        </label>
        <label>
          País
          <input
            value={props.country}
            onChange={(event) => props.onChange(`${props.fieldPrefix}Country` as keyof PublicRegistrationPayload, event.target.value)}
            placeholder="Argentina"
          />
          <FieldError message={fieldError('Country')} />
        </label>
        <label>
          CUIL {isArgentina(props.country) ? '(obligatorio)' : '(opcional)'}
          <input
            inputMode="numeric"
            value={props.cuil}
            readOnly={props.lookup.cuilLocked}
            onChange={(event) => props.onChange(`${props.fieldPrefix}Cuil` as keyof PublicRegistrationPayload, event.target.value)}
            placeholder="20-12345678-6"
          />
          {props.lookup.cuilLocked ? <small className="field-hint">El CUIL existente se conserva y no puede modificarse desde la inscripción.</small> : null}
          <FieldError message={fieldError('Cuil')} />
        </label>
        <label>
          Fecha de nacimiento
          <input
            type="date"
            value={props.birthDate}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}BirthDate` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          />
          <FieldError message={fieldError('BirthDate')} />
        </label>
        <label>
          Celular
          <input
            value={props.phone}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}Phone` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          />
          <FieldError message={fieldError('Phone')} />
        </label>
        <label>
          Instagram
          <input
            value={props.instagram}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}Instagram` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          />
          <FieldError message={fieldError('Instagram')} />
        </label>
        <label>
          <span className="field-label-row">
            <span>Talle de camiseta</span>
            <a className="guide-link" href="#guia-talles">
              Ver guia
            </a>
          </span>
          <select
            value={props.shirtSize}
            onChange={(event) =>
              props.onChange(
                `${props.fieldPrefix}ShirtSize` as keyof PublicRegistrationPayload,
                event.target.value,
              )
            }
          >
            {shirtSizeLabels.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <FieldError message={fieldError('ShirtSize')} />
        </label>
        <div className="player-photo-field" role="group" aria-labelledby={`${props.fieldPrefix}-photo-label`}>
          <span id={`${props.fieldPrefix}-photo-label`} className="field-label">Foto del/de la jugador/a</span>
          <div className="player-photo-actions">
            <button type="button" className="secondary-button" onClick={() => fileInput.current?.click()}>Buscar en archivos</button>
            {showCamera ? <button type="button" className="secondary-button" onClick={() => cameraInput.current?.click()}>Usar cámara</button> : null}
          </div>
          <input ref={fileInput} type="file" accept="image/*" hidden aria-label={`Archivo de foto: ${props.title}`} onChange={selectPhoto} />
          {showCamera ? <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden aria-label={`Cámara: ${props.title}`} onChange={selectPhoto} /> : null}
          {props.photo ? <small className="field-hint">{props.photo.name}</small> : null}
          {!props.photo && props.existingPhotoName ? <small className="field-hint">Foto cargada: {props.existingPhotoName}. Se conserva si no seleccionás otra.</small> : null}
          <small className="field-hint">Sube una imagen para que te presentemos en redes como pelotari. La optimizamos automaticamente antes de enviarla.</small>
          {props.photoMessage ? <small className="field-hint" role="status">{props.photoMessage}</small> : null}
          <FieldError message={fieldError('Photo')} />
        </div>
      </div>
      <fieldset className="player-agreement-options">
        <legend>Tenés acuerdo con:</legend>
        <small className="field-hint">Podés marcar una opción o dejar todas sin marcar.</small>
        <div className="player-agreement-brands">
          {['Guastavino', 'Dabber', 'Otra'].map((brand) => (
            <label key={brand} className="checkbox-row">
              <input type="checkbox" checked={props.hasCommercialAgreement && props.commercialAgreementDetails === brand}
                onChange={(event) => props.onCommercialAgreementChange(event.target.checked, event.target.checked ? brand : '')} />
              {brand}
            </label>
          ))}
        </div>
        {shouldRequire ? <FieldError message={fieldError('CommercialAgreementDetails')} /> : null}
      </fieldset>
    </div>
  );
}

function FieldError({ message }: { message?: string }) { return message ? <small className="field-error">{message}</small> : null; }

async function optimizePhoto(file: File) {
  const image = await loadImage(file);
  let maxSide = 1600;
  for (const quality of [0.84, 0.74, 0.64]) {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo crear la imagen optimizada');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob) throw new Error('No se pudo comprimir la imagen');
    if (blob.size <= 8 * 1024 * 1024 || quality === 0.64) return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp' });
    maxSide = 1280;
  }
  return file;
}

async function loadImage(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function formatFileSize(bytes: number) { return `${(bytes / 1024 / 1024).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`; }

function validateRegistration(form: PublicRegistrationPayload, paymentProof: File | null, feeWaived: boolean): FieldErrors {
  const errors: FieldErrors = {};
  const required = (field: keyof PublicRegistrationPayload, label: string, min = 1) => { if (!String(form[field] ?? '').trim() || String(form[field] ?? '').trim().length < min) errors[field] = min > 1 ? `${label} debe tener al menos ${min} caracteres.` : `${label} es obligatorio.`; };
  required('representingText', 'La ciudad o provincia', 4);
  if (!form.tournamentAvailabilityConfirmed) errors.tournamentAvailabilityConfirmed = 'Debes confirmar disponibilidad.';
  if (form.heardAboutSource === 'OTHER') required('heardAboutOtherText', 'El otro medio', 2);
  if (form.contactEmail && !/^\S+@\S+\.\S+$/.test(form.contactEmail)) errors.contactEmail = 'Ingresá un email válido.';
  if (!feeWaived && !paymentProof) errors.paymentProof = 'Debes adjuntar el comprobante de pago.';
  (['playerOne', 'playerTwo', 'playerThree'] as PlayerFieldPrefix[]).forEach((prefix, index) => {
    const active = index < 2 || Boolean(String(form[`${prefix}Name` as keyof PublicRegistrationPayload] ?? '').trim());
    if (!active) return;
    const names: [string, string, number][] = [['Name', 'El nombre', 4], ['Dni', 'El DNI', 6], ['Country', 'El país', 2], ['BirthDate', 'La fecha de nacimiento', 1], ['Phone', 'El celular', 6]];
    names.forEach(([suffix, label, min]) => { const field = `${prefix}${suffix}` as keyof PublicRegistrationPayload; required(field, label, min); });
    const country = String(form[`${prefix}Country` as keyof PublicRegistrationPayload] ?? '');
    const cuil = String(form[`${prefix}Cuil` as keyof PublicRegistrationPayload] ?? '');
    const dni = String(form[`${prefix}Dni` as keyof PublicRegistrationPayload] ?? '');
    if (isArgentina(country) && !cuil.trim()) errors[`${prefix}Cuil`] = 'El CUIL es obligatorio para jugadores/as argentinos/as.';
    else if (cuil.trim() && !validCuilForDni(cuil, dni)) errors[`${prefix}Cuil`] = 'Ingresá un CUIL válido que corresponda al DNI.';
    const agreement = form[`${prefix}HasCommercialAgreement` as keyof PublicRegistrationPayload];
    if (agreement && !form[`${prefix}CommercialAgreementDetails` as keyof PublicRegistrationPayload]) errors[`${prefix}CommercialAgreementDetails`] = 'Seleccioná una marca.';
  });
  return errors;
}

function validationErrorsFromMessage(message: string): FieldErrors {
  const fields = ['playerOneName', 'playerOneDni', 'playerOneCountry', 'playerOneCuil', 'playerOneBirthDate', 'playerOnePhone', 'playerOneCommercialAgreementDetails', 'playerTwoName', 'playerTwoDni', 'playerTwoCountry', 'playerTwoCuil', 'playerTwoBirthDate', 'playerTwoPhone', 'playerTwoCommercialAgreementDetails', 'playerThreeName', 'playerThreeDni', 'playerThreeCountry', 'playerThreeCuil', 'playerThreeBirthDate', 'playerThreePhone', 'playerThreeCommercialAgreementDetails', 'representingText', 'contactEmail'];
  return fields.reduce<FieldErrors>((errors, field) => {
    if (message.includes(field)) errors[field] = 'Revisá este campo.';
    return errors;
  }, {});
}

function normalizeCountry(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function isArgentina(value: string) {
  return normalizeCountry(value) === 'argentina';
}

function validCuilForDni(value: string, dniValue: string) {
  const cuil = value.replace(/\D/g, '');
  const dni = dniValue.replace(/\D/g, '').padStart(8, '0');
  if (cuil.length !== 11 || cuil.slice(2, 10) !== dni) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const remainder = weights.reduce((total, weight, index) => total + Number(cuil[index]) * weight, 0) % 11;
  const verifier = remainder === 0 ? 0 : remainder === 1 ? 9 : 11 - remainder;
  return Number(cuil[10]) === verifier;
}
