import { PCE_COMMENT_CRITERIA, PCE_DURATION_SECONDS, PCE_PROFILE_ID, PCE_SHORT_CRITERION, PCE_SHORT_QUESTIONS, PCE_TEST_QUESTIONS, PCE_TEXTS, getPceModel } from "../data/pceUned.js";
import { evaluateResponses } from "./evaluation.js";

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

export function scorePceTest(questions, answers = {}) {
  let correct = 0;
  let wrong = 0;
  const details = questions.map((question) => {
    const selected = answers[question.id];
    const valid = Number.isInteger(selected) && selected >= 0 && selected < question.options.length;
    if (valid && selected === question.answer) correct += 1;
    else if (valid) wrong += 1;
    return { ...question, selected: valid ? selected : null, isCorrect: valid && selected === question.answer };
  });
  return { correct, wrong, blank: questions.length - correct - wrong, score: round(correct * 0.25 - wrong * 0.05), details };
}

export function createPceAttempt(modelId, now = Date.now()) {
  const model = getPceModel(modelId);
  return { version: 1, profileId: PCE_PROFILE_ID, modelId: model.id, shortId: model.shortIds[0], textId: model.textIds[0], shortResponses: {}, commentResponses: {}, testAnswers: {}, deadline: now + PCE_DURATION_SECONDS * 1000 };
}

export function validatePceDraft(value) {
  if (!value || value.version !== 1 || value.profileId !== PCE_PROFILE_ID || !Number.isFinite(value.deadline)) return null;
  const model = getPceModel(value.modelId);
  if (model.id !== value.modelId || !model.shortIds.includes(value.shortId) || !model.textIds.includes(value.textId)) return null;
  const records = [value.shortResponses, value.commentResponses, value.testAnswers];
  if (records.some((record) => !record || typeof record !== "object" || Array.isArray(record))) return null;
  if (Object.values(value.shortResponses).some((response) => typeof response !== "string")) return null;
  if (Object.values(value.commentResponses).some((responses) => !responses || typeof responses !== "object" || Array.isArray(responses) || Object.values(responses).some((response) => typeof response !== "string"))) return null;
  return value;
}

export function pceRemainingSeconds(deadline, now = Date.now()) {
  return Math.max(0, Math.min(PCE_DURATION_SECONDS, Math.ceil((deadline - now) / 1000)));
}

export function evaluatePceAttempt(attempt) {
  const model = getPceModel(attempt.modelId);
  const selectedShort = PCE_SHORT_QUESTIONS.find((item) => item.id === attempt.shortId && model.shortIds.includes(item.id));
  const selectedText = PCE_TEXTS.find((text) => text.id === attempt.textId && model.textIds.includes(text.id));
  if (!selectedShort || !selectedText) throw new Error("El intento no corresponde al modelo seleccionado.");
  const shortResult = evaluateResponses({ responses: { short: attempt.shortResponses[selectedShort.id] || "" }, criteria: [PCE_SHORT_CRITERION], selectedText: selectedShort.reference });
  const commentResult = evaluateResponses({ responses: attempt.commentResponses[selectedText.id] || {}, criteria: PCE_COMMENT_CRITERIA, selectedText });
  const questions = model.testIds.map((id) => PCE_TEST_QUESTIONS.find((question) => question.id === id));
  const test = scorePceTest(questions, attempt.testAnswers);
  const total = round(Math.max(0, Math.min(10, shortResult.total + test.score + commentResult.total)));
  const testSection = { id: "test", label: "2. Test: corrección objetiva", max: 2, score: test.score, status: `${test.correct} aciertos · ${test.wrong} errores · ${test.blank} en blanco`, positives: [], improvements: [], evidence: "", warnings: [] };
  return { total, maximum: 10, percentage: Math.round(total * 10), sections: [...shortResult.sections, testSection, ...commentResult.sections], warnings: [...shortResult.warnings, ...commentResult.warnings], skills: { ...shortResult.skills, ...commentResult.skills }, globalFeedback: "El test tiene corrección objetiva. Las respuestas escritas reciben una estimación formativa que debe revisar el profesor; no es una nota oficial UNED. La nota final se limita al intervalo 0–10.", test, selectedShort, selectedText };
}
