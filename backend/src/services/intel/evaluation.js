"use strict";

/* What kind of "intelligence" is really running. This is reported to the app as it is: StudyOS ships rules and statistics, and no trained model.
   A model is only listed as active when it exists in the registry with an evaluation that beat the rule-based baseline; no such model exists yet. */
function mlStatus(aiConfigured) {
  return {
    trainedModels: [],
    note: "No machine-learning model is trained or deployed. One student's history is too small to train a reliable model, and pooling students' private records would need explicit consent and a privacy design that does not exist yet.",
    methods: [
      { name: "Study Score, task priority, plans, exam readiness, knowledge gaps", kind: "rules" },
      { name: "Weekly forecast, task duration, flashcard recall estimate", kind: "statistics" },
      { name: "Flame assistant", kind: aiConfigured ? "external language model (configured)" : "external language model (not configured)" },
    ],
    registry: { versioned: true, rollbackTo: "rule-based baselines (always available)", requirement: "A model may be activated only after a time-ordered evaluation shows it beats its baseline." },
  };
}
module.exports = { mlStatus };
