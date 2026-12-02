import { Link } from 'react-router-dom';
import { frequentlyAskedQuestions } from '../lib/faq-content';

export function FaqPage() {
  return <section className="content-band faq-page">
    <header className="faq-heading">
      <div>
        <p className="eyebrow">Información para participantes</p>
        <h1>Preguntas frecuentes</h1>
        <p>Reunimos las dudas más habituales sobre la Copa Leyendas. La información de febrero de 2027 es preliminar y se actualizará cuando la edición quede confirmada.</p>
      </div>
      <aside aria-label="Próxima edición">
        <span>Próxima edición · fecha tentativa</span>
        <strong>26, 27 y 28 de febrero de 2027</strong>
        <p>Preinscripción para equipos del interior prevista para enero.</p>
      </aside>
    </header>

    <div className="faq-list">
      {frequentlyAskedQuestions.map((item, index) => <details key={item.question} open={index === 0}>
        <summary>{item.question}<span aria-hidden="true">+</span></summary>
        <div>{item.answer.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{item.link && <Link className="inline-link" to={item.link.to}>{item.link.label}</Link>}</div>
      </details>)}
    </div>
  </section>;
}
