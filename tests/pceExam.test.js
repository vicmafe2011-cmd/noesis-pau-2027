import assert from "node:assert/strict";
import test from "node:test";
import { PAU_PROFILES } from "../src/data/pauProfiles.js";
import { PCE_COMMENT_CRITERIA, PCE_DURATION_SECONDS, PCE_MODELS, PCE_PROFILE_ID, PCE_SHORT_QUESTIONS, PCE_TEST_QUESTIONS, PCE_TEXTS } from "../src/data/pceUned.js";
import { createPceAttempt, evaluatePceAttempt, pceRemainingSeconds, scorePceTest, validatePceDraft } from "../src/lib/pceExam.js";

test("PCE is an additional profile with four complete 2+2+6 models", () => {
  assert.ok(PAU_PROFILES["canarias-2027"]);
  assert.ok(PAU_PROFILES["valenciana-2026"]);
  assert.ok(PAU_PROFILES["murcia-2026"]);
  const profile = PAU_PROFILES[PCE_PROFILE_ID];
  assert.equal(profile.examMode, "pce");
  assert.equal(profile.examCriteria.reduce((sum, item) => sum + item.max, 0), 10);
  assert.equal(PCE_MODELS.length, 4);
  const periods = { "pce-platon": "ancient", "pce-aristoteles": "ancient", "pce-tomas": "medieval", "pce-descartes": "modern", "pce-kant": "modern", "pce-marx": "contemporary", "pce-nietzsche": "contemporary", "pce-ortega": "contemporary" };
  for (const model of PCE_MODELS) {
    assert.equal(new Set(model.shortIds).size, 2);
    assert.equal(new Set(model.testIds).size, 8);
    assert.equal(new Set(model.textIds).size, 2);
    model.shortIds.forEach((id) => assert.ok(PCE_SHORT_QUESTIONS.some((item) => item.id === id)));
    model.testIds.forEach((id) => assert.ok(PCE_TEST_QUESTIONS.some((item) => item.id === id && item.options.length === 3 && item.options[item.answer])));
    model.textIds.forEach((id) => assert.ok(PCE_TEXTS.some((item) => item.id === id)));
    assert.notEqual(periods[model.textIds[0]], periods[model.textIds[1]]);
  }
  assert.deepEqual([...new Set(PCE_MODELS.flatMap((model) => model.textIds))].sort(), [...profile.practiceTextIds].sort());
});

test("test scoring preserves 0.25/0.05 precision and blanks", () => {
  const questions = PCE_MODELS[0].testIds.map((id) => PCE_TEST_QUESTIONS.find((item) => item.id === id));
  const allCorrect = Object.fromEntries(questions.map((item) => [item.id, item.answer]));
  const allWrong = Object.fromEntries(questions.map((item) => [item.id, (item.answer + 1) % 3]));
  assert.equal(scorePceTest(questions, allCorrect).score, 2);
  assert.equal(scorePceTest(questions, allWrong).score, -0.4);
  assert.equal(scorePceTest(questions).blank, 8);
  const mixed = { [questions[0].id]: questions[0].answer, [questions[1].id]: (questions[1].answer + 1) % 3, [questions[2].id]: null, [questions[3].id]: 99 };
  const result = scorePceTest(questions, mixed);
  assert.equal(result.score, 0.2);
  assert.equal(result.correct, 1);
  assert.equal(result.wrong, 1);
  assert.equal(result.blank, 6);
});

test("only chosen question and text count, and test contributes to /10", () => {
  const attempt = createPceAttempt("pce-1", 1000);
  const model = PCE_MODELS[0];
  attempt.shortResponses[model.shortIds[1]] = PCE_SHORT_QUESTIONS.find((item) => item.id === model.shortIds[1]).reference.solution;
  const unselectedText = PCE_TEXTS.find((text) => text.id === model.textIds[1]);
  attempt.commentResponses[unselectedText.id] = Object.fromEntries(PCE_COMMENT_CRITERIA.map((criterion) => [criterion.id, unselectedText.solution.repeat(10)]));
  model.testIds.forEach((id) => { attempt.testAnswers[id] = PCE_TEST_QUESTIONS.find((item) => item.id === id).answer; });
  const result = evaluatePceAttempt(attempt);
  assert.equal(result.total, 2);
  assert.equal(result.maximum, 10);
  assert.equal(result.sections.length, 4);
  assert.equal(result.selectedText.id, model.textIds[0]);
  assert.equal(result.selectedShort.id, model.shortIds[0]);
  attempt.shortId = model.shortIds[1];
  assert.ok(evaluatePceAttempt(attempt).total > 2);
});

test("penalties never put the final exam grade below zero", () => {
  const attempt = createPceAttempt("pce-2");
  PCE_MODELS[1].testIds.forEach((id) => { const question = PCE_TEST_QUESTIONS.find((item) => item.id === id); attempt.testAnswers[id] = (question.answer + 1) % 3; });
  const result = evaluatePceAttempt(attempt);
  assert.equal(result.test.score, -0.4);
  assert.equal(result.total, 0);
});

test("deadline survives navigation and elapsed time, capped at 90 minutes", () => {
  const attempt = createPceAttempt("pce-3", 1000);
  assert.equal(pceRemainingSeconds(attempt.deadline, 1000), PCE_DURATION_SECONDS);
  assert.equal(pceRemainingSeconds(attempt.deadline, 61000), PCE_DURATION_SECONDS - 60);
  assert.equal(pceRemainingSeconds(attempt.deadline, attempt.deadline + 1), 0);
  assert.equal(pceRemainingSeconds(attempt.deadline, -1000), PCE_DURATION_SECONDS);
});

test("valid drafts resume exactly; malformed or cross-profile drafts are rejected", () => {
  const attempt = createPceAttempt("pce-4");
  attempt.shortResponses[attempt.shortId] = "Mi respuesta";
  attempt.testAnswers[PCE_MODELS[3].testIds[0]] = 0;
  assert.deepEqual(validatePceDraft(JSON.parse(JSON.stringify(attempt))), attempt);
  assert.equal(validatePceDraft(null), null);
  assert.equal(validatePceDraft({ ...attempt, profileId: "canarias-2027" }), null);
  assert.equal(validatePceDraft({ ...attempt, modelId: "unknown" }), null);
  assert.equal(validatePceDraft({ ...attempt, textId: "pce-platon" }), null);
  assert.equal(validatePceDraft({ ...attempt, shortResponses: { bad: {} } }), null);
  assert.equal(validatePceDraft({ ...attempt, commentResponses: { bad: "text" } }), null);
  assert.equal(validatePceDraft({ ...attempt, deadline: "bad" }), null);
});
