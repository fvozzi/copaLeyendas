import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

export type PublicLocale = 'es' | 'fr';
export const publicLocales: Array<{ code: PublicLocale; shortLabel: string; label: string }> = [
  { code: 'es', shortLabel: 'ES', label: 'Español' },
  { code: 'fr', shortLabel: 'FR', label: 'Français' },
];

const STORAGE_KEY = 'copa-leyendas-public-language';
const PublicLanguageContext = createContext<{ locale: PublicLocale; setLocale: (locale: PublicLocale) => void; messages: Record<string, string> }>({ locale: 'es', setLocale: () => undefined, messages: {} });

export function PublicLanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<PublicLocale>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'es' || stored === 'fr') return stored;
    return navigator.language.toLocaleLowerCase().startsWith('fr') ? 'fr' : 'es';
  });
  const [messages, setMessages] = useState<Record<string, string>>({});
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }, [locale]);
  useEffect(() => {
    let active = true;
    if (locale === 'es') { setMessages({}); return () => { active = false; }; }
    import('./public-fr').then((catalog) => { if (active) setMessages(catalog.publicFrenchMessages); });
    return () => { active = false; };
  }, [locale]);
  const value = useMemo(() => ({ locale, setLocale, messages }), [locale, messages]);
  return <PublicLanguageContext.Provider value={value}>{children}</PublicLanguageContext.Provider>;
}

export function usePublicLanguage() {
  return useContext(PublicLanguageContext);
}

interface TranslationState { source: string; rendered: string }
const textStates = new WeakMap<Text, TranslationState>();
const attributeStates = new WeakMap<Element, Map<string, TranslationState>>();
const translatedAttributes = ['placeholder', 'aria-label', 'title', 'alt'] as const;

export function PublicDocumentTranslator({ rootRef }: { rootRef: RefObject<HTMLElement | null> }) {
  const { locale, messages } = usePublicLanguage();
  const localeRef = useRef(locale);
  const messagesRef = useRef(messages);
  localeRef.current = locale;
  messagesRef.current = messages;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const translateTextNode = (node: Text) => {
      const current = node.data;
      const previous = textStates.get(node);
      const source = previous && current === previous.rendered ? previous.source : current;
      const rendered = translatePreservingSpace(source, localeRef.current, messagesRef.current);
      textStates.set(node, { source, rendered });
      if (current !== rendered) node.data = rendered;
    };
    const translateElement = (element: Element) => {
      let states = attributeStates.get(element);
      if (!states) { states = new Map(); attributeStates.set(element, states); }
      for (const attribute of translatedAttributes) {
        const current = element.getAttribute(attribute);
        if (current === null) continue;
        const previous = states.get(attribute);
        const source = previous && current === previous.rendered ? previous.source : current;
        const rendered = translatePublicText(source, localeRef.current, messagesRef.current);
        states.set(attribute, { source, rendered });
        if (current !== rendered) element.setAttribute(attribute, rendered);
      }
    };
    const translateTree = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) translateTextNode(node as Text);
      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as Element;
        if (['SCRIPT', 'STYLE'].includes(element.tagName)) return;
        translateElement(element);
      }
      node.childNodes.forEach(translateTree);
    };
    translateTree(root);
    const observer = new MutationObserver((mutations) => mutations.forEach((mutation) => {
      if (mutation.type === 'characterData') translateTextNode(mutation.target as Text);
      if (mutation.type === 'attributes') translateElement(mutation.target as Element);
      mutation.addedNodes.forEach(translateTree);
    }));
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...translatedAttributes] });
    return () => observer.disconnect();
  }, [locale, messages, rootRef]);
  return null;
}

export function translatePublicText(source: string, locale: PublicLocale, messages: Record<string, string> = {}) {
  if (locale === 'es') return source;
  const exact = messages[source];
  if (exact) return exact;
  const replacements: Array<[RegExp, (...matches: string[]) => string]> = [
    [/^(\d+) canchas encontradas?$/, (_all, count) => `${count} terrain${count === '1' ? '' : 's'} trouvé${count === '1' ? '' : 's'}`],
    [/^(\d+) jugadores\/as registrados$/, (_all, count) => `${count} joueuses et joueurs recensés`],
    [/^(\d+) jugadores\/as$/, (_all, count) => `${count} joueuses et joueurs`],
    [/^Búsqueda: (.+)$/, (_all, term) => `Recherche : ${term}`],
    [/^Hasta (\d+) años$/, (_all, age) => `Jusqu’à ${age} ans`],
    [/^Desde (\d+) años$/, (_all, age) => `À partir de ${age} ans`],
    [/^(\d+) a (\d+) años$/, (_all, from, to) => `De ${from} à ${to} ans`],
    [/^(\d+) años$/, (_all, age) => `${age} ans`],
    [/^Frontis: (.+)$/, (_all, value) => `Frontis : ${translatePublicText(value, 'fr', messages)}`],
    [/^Color: (.+)$/, (_all, value) => `Couleur : ${translatePublicText(value, 'fr', messages)}`],
    [/^Inaugurada: (.+)$/, (_all, date) => `Ouvert le : ${date}`],
    [/^Share: (.+)$/, (_all, value) => `Pan coupé : ${translatePublicText(value, 'fr', messages)}`],
    [/^Rebote: (.+)$/, (_all, value) => `Mur de rebond : ${value}`],
    [/^Foto (\d+) de (\d+)$/, (_all, current, total) => `Photo ${current} sur ${total}`],
    [/^Fotos de (.+)$/, (_all, name) => `Photos de ${name}`],
    [/^Resultados de (.+)$/, (_all, name) => `Résultats de ${name}`],
    [/^Cargando (.+)\.\.\.$/, (_all, subject) => `Chargement de ${subject.toLocaleLowerCase()}…`],
  ];
  for (const [pattern, replacement] of replacements) if (pattern.test(source)) return source.replace(pattern, (...matches) => replacement(...matches));
  return source;
}

function translatePreservingSpace(value: string, locale: PublicLocale, messages: Record<string, string>) {
  if (!value.trim()) return value;
  const leading = value.match(/^\s*/)?.[0] ?? '';
  const trailing = value.match(/\s*$/)?.[0] ?? '';
  const core = value.slice(leading.length, value.length - trailing.length || undefined);
  return `${leading}${translatePublicText(core, locale, messages)}${trailing}`;
}
