import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Save, Timer } from "lucide-react";
import { CriterionFields, RubricResult, readStoredJson } from "./content.jsx";
import { PCE_COMMENT_CRITERIA, PCE_DRAFT_KEY, PCE_DURATION_SECONDS, PCE_MODELS, PCE_PROFILE, PCE_SHORT_CRITERION, PCE_SHORT_QUESTIONS, PCE_TEST_QUESTIONS, PCE_TEXTS, getPceModel } from "./data/pceUned.js";
import { createPceAttempt, evaluatePceAttempt, pceRemainingSeconds, validatePceDraft } from "./lib/pceExam.js";

const buttonClass = "rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold disabled:opacity-50";

export default function PceExam({ onComplete }) {
  const [modelId, setModelId] = useState(PCE_MODELS[0].id);
  const [draft, setDraft] = useState(() => validatePceDraft(readStoredJson(PCE_DRAFT_KEY, null)));
  const [attempt, setAttempt] = useState(null);
  const [remaining, setRemaining] = useState(PCE_DURATION_SECONDS);
  const [result, setResult] = useState(null);
  const [storageError, setStorageError] = useState(false);
  const submitted = useRef(false);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  const model = getPceModel(attempt?.modelId || modelId);
  const shorts = model.shortIds.map((id) => PCE_SHORT_QUESTIONS.find((question) => question.id === id));
  const questions = model.testIds.map((id) => PCE_TEST_QUESTIONS.find((question) => question.id === id));
  const choices = model.textIds.map((id) => PCE_TEXTS.find((text) => text.id === id));
  const selectedText = choices.find((text) => text.id === attempt?.textId) || choices[0];
  const selectedShort = shorts.find((question) => question.id === attempt?.shortId) || shorts[0];

  const finish = useCallback((timedOut = false) => {
    if (!attempt || submitted.current) return;
    submitted.current = true;
    const evaluated = { ...evaluatePceAttempt(attempt), timedOut };
    setResult(evaluated);
    setDraft(null);
    try { localStorage.removeItem(PCE_DRAFT_KEY); } catch { setStorageError(true); }
    onCompleteRef.current(evaluated, getPceModel(attempt.modelId).label);
  }, [attempt]);

  useEffect(() => {
    if (!attempt || result) return undefined;
    const tick = () => {
      const seconds = pceRemainingSeconds(attempt.deadline);
      setRemaining(seconds);
      if (seconds === 0) finish(true);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [attempt, finish, result]);

  useEffect(() => {
    if (!attempt || result || submitted.current) return;
    try { localStorage.setItem(PCE_DRAFT_KEY, JSON.stringify(attempt)); }
    catch { queueMicrotask(() => setStorageError(true)); }
  }, [attempt, result]);

  const start = () => {
    if ((attempt && !result) || draft) {
      if (!window.confirm("El nuevo simulacro sustituirá el borrador PCE guardado. ¿Quieres continuar?")) return;
    }
    submitted.current = false;
    setResult(null);
    setDraft(null);
    setRemaining(PCE_DURATION_SECONDS);
    setAttempt(createPceAttempt(modelId));
  };

  const resume = () => {
    submitted.current = false;
    setModelId(draft.modelId);
    setRemaining(pceRemainingSeconds(draft.deadline));
    setAttempt(draft);
    setDraft(null);
  };

  const update = (patch) => {
    if (submitted.current || !attempt) return;
    if (pceRemainingSeconds(attempt.deadline) === 0) { finish(true); return; }
    setAttempt((previous) => ({ ...previous, ...patch }));
  };

  return (
    <section className="space-y-5" aria-label="Simulador PCE UNED">
      <div className="rounded-3xl border border-indigo-200 bg-indigo-50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sm font-bold text-indigo-700">PCE UNED · Historia de la Filosofía</p><h2 className="text-2xl font-black">Simulacros PCE 2027</h2></div>
          <p role="timer" aria-label="Tiempo restante" className={`flex items-center rounded-2xl bg-white px-4 py-2 font-bold ${remaining < 600 ? "text-red-700" : "text-indigo-950"}`}><Timer className="mr-2 h-4 w-4" />{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>
        </div>
        <p className="mt-3 text-sm">90 minutos · Sin material de consulta · 10 puntos. Elige una de dos semiabiertas (2 p.), responde ocho test (2 p.) y escoge un texto A/B para los dos desarrollos (3 + 3 p.).</p>
        <p className="mt-2 text-xs text-slate-600">{PCE_PROFILE.status} Estos cuatro simulacros y sus fragmentos son materiales didácticos propios, no exámenes oficiales reproducidos.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-60 text-sm font-bold">Modelo de entrenamiento<select disabled={Boolean(attempt && !result)} value={modelId} onChange={(event) => setModelId(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-3">{PCE_MODELS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <button type="button" className={`${buttonClass} !bg-slate-950 text-white`} onClick={start}>{attempt ? "Empezar otro simulacro" : "Empezar simulacro PCE"}</button>
          {!attempt && draft && <button type="button" className={buttonClass} onClick={resume}><Save className="mr-2 inline h-4 w-4" />Continuar borrador PCE</button>}
        </div>
        <p className="mt-3 text-xs text-slate-600">El reloj sigue desde el inicio aunque cierres la página o cambies de sección. Al recuperar el borrador se entrega automáticamente si los 90 minutos han terminado. El borrador se guarda en este navegador.</p>
        {storageError && <p role="alert" className="mt-3 text-sm text-red-700">No se ha podido guardar el borrador en este navegador. Conserva una copia de tus respuestas antes de salir.</p>}
      </div>

      {attempt && <>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-xl font-black">1. Pregunta semiabierta · 2 puntos</h3>
          <p className="mt-2 text-sm text-slate-600">Escoge una sola opción. Extensión máxima de referencia: 6–8 líneas en el papel; las líneas de pantalla varían según el dispositivo.</p>
          <fieldset disabled={Boolean(result)} className="mt-4 grid gap-3 md:grid-cols-2"><legend className="sr-only">Elige la pregunta semiabierta</legend>{shorts.map((question, index) => <label key={question.id} className={`rounded-2xl border p-4 ${attempt.shortId === question.id ? "border-indigo-600 bg-indigo-50" : "border-slate-200"}`}><input type="radio" name="pce-short" value={question.id} checked={attempt.shortId === question.id} onChange={() => update({ shortId: question.id })} className="mr-2" /><span className="font-bold">Opción {index + 1}.</span> {question.question}</label>)}</fieldset>
          <div className="mt-4"><CriterionFields criteria={[{ ...PCE_SHORT_CRITERION, label: selectedShort.question }]} responses={{ short: attempt.shortResponses[selectedShort.id] || "" }} disabled={Boolean(result)} onChange={(_, value) => update({ shortResponses: { ...attempt.shortResponses, [selectedShort.id]: value } })} /></div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-xl font-black">2. Test · 2 puntos</h3><p className="mt-2 text-sm text-slate-600">Ocho preguntas y tres alternativas por pregunta. Acierto: +0,25; error: −0,05; en blanco: 0. Puedes dejar cualquier pregunta sin responder.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">{questions.map((question, index) => <fieldset disabled={Boolean(result)} key={question.id} className="rounded-2xl border border-slate-200 p-4"><legend className="px-1 text-sm font-bold">{index + 1}. {question.question}</legend>{question.options.map((option, optionIndex) => <label key={optionIndex} className="mt-2 flex gap-2 rounded-xl bg-slate-50 p-3 text-sm"><input className="mt-1" type="radio" name={`pce-test-${question.id}`} checked={attempt.testAnswers[question.id] === optionIndex} onChange={() => update({ testAnswers: { ...attempt.testAnswers, [question.id]: optionIndex } })} />{String.fromCharCode(97 + optionIndex)}) {option}</label>)}<button type="button" disabled={Boolean(result)} onClick={() => update({ testAnswers: { ...attempt.testAnswers, [question.id]: null } })} className="mt-3 text-xs font-semibold text-indigo-700 underline disabled:opacity-50">Dejar en blanco</button></fieldset>)}</div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-xl font-black">3. Comentario de texto · 6 puntos</h3><p className="mt-2 text-sm text-slate-600">Escoge A o B y responde las dos cuestiones sobre el mismo texto. Cada desarrollo vale 3 puntos, incluidos 0,5 por expresión, corrección y presentación, que debe revisar el profesor. Los fragmentos son adaptaciones propias de obras del corpus de referencia.</p>
          <fieldset disabled={Boolean(result)} className="mt-4 grid gap-4 lg:grid-cols-2"><legend className="sr-only">Elige el texto del comentario</legend>{choices.map((text, index) => <label key={text.id} className={`rounded-2xl border p-5 ${attempt.textId === text.id ? "border-indigo-600 bg-indigo-50" : "border-slate-200"}`}><span className="font-bold"><input type="radio" name="pce-text" checked={attempt.textId === text.id} onChange={() => update({ textId: text.id })} className="mr-2" />Texto {index === 0 ? "A" : "B"} · {text.philosopher}</span><p className="mt-1 text-xs text-slate-500">{text.work} · Adaptación didáctica</p><p className="mt-3 text-sm leading-relaxed">{text.quote}</p></label>)}</fieldset>
          <p className="mt-5 text-sm font-bold text-indigo-800">Respondiendo sobre: {selectedText.philosopher} · {selectedText.work}</p>
          <div className="mt-3"><CriterionFields criteria={PCE_COMMENT_CRITERIA} responses={attempt.commentResponses[selectedText.id] || {}} disabled={Boolean(result)} onChange={(id, value) => update({ commentResponses: { ...attempt.commentResponses, [selectedText.id]: { ...attempt.commentResponses[selectedText.id], [id]: value } } })} /></div>
          <button type="button" disabled={Boolean(result)} className={`${buttonClass} mt-5 !bg-slate-950 text-white`} onClick={() => finish(pceRemainingSeconds(attempt.deadline) === 0)}>Entregar examen PCE</button>
        </div>
      </>}

      {result && <div aria-live="polite">
        {result.timedOut && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm"><AlertTriangle className="mr-2 inline h-4 w-4" />Se agotó el tiempo. El simulacro se ha entregado automáticamente.</p>}
        <RubricResult result={result} title="Resultado PCE UNED" />
        <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-6"><h3 className="text-xl font-black">Revisión y respuestas orientativas</h3><p className="mt-3 text-sm"><strong>Semiabierta:</strong> {result.selectedShort.reference.solution}</p><p className="mt-3 text-sm"><strong>Texto y autor:</strong> {result.selectedText.solution}</p><p className="mt-3 text-sm"><strong>Posible comparación:</strong> {result.selectedText.comparison}</p><h4 className="mt-5 font-bold">Test: {result.test.correct} aciertos · {result.test.wrong} errores · {result.test.blank} en blanco</h4><ol className="mt-3 list-decimal space-y-3 pl-5 text-sm">{result.test.details.map((question) => <li key={question.id}><p className="font-bold">{question.question}</p><p>Tu respuesta: {question.selected === null ? "En blanco" : `${String.fromCharCode(97 + question.selected)}) ${question.options[question.selected]}`}</p><p className="text-indigo-800">Correcta: {String.fromCharCode(97 + question.answer)}) {question.options[question.answer]}</p><p className="text-slate-600">{question.explanation}</p></li>)}</ol></div>
      </div>}

      <div className="rounded-3xl border border-slate-200 bg-white p-6"><h3 className="text-lg font-black">Documentación y modelo oficial UNED</h3><p className="mt-2 text-sm text-slate-600">El PDF de 2026 sirve para consultar un examen oficial; su número de preguntas corresponde al formato anterior. Los simulacros de esta sección siguen los cambios anunciados para 2027.</p><div className="mt-4 grid gap-3 md:grid-cols-2">{PCE_PROFILE.officialResources.map((resource) => <a key={resource.url} className="rounded-2xl border border-indigo-200 p-4 text-sm font-bold text-indigo-800 hover:bg-indigo-50" href={resource.url} target="_blank" rel="noreferrer">{resource.label}<ExternalLink className="ml-2 inline h-4 w-4" /></a>)}</div></div>
    </section>
  );
}
