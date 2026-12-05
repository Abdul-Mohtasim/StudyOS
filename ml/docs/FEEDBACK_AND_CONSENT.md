# Feedback, outcomes and (future) real-data learning: design only

**Status: design. Nothing in this document is built or switched on.** No student data is used by `studyos_ml`, and no code here can read the production database.

1. **Feedback is not ground truth.** An accept or dismiss records a reaction. Whether something helped is a separate outcome (a task finished, a card recalled) recorded as its own event. They are stored apart and never mixed into one label.
2. **Impressions, accepts, dismissals, completions:** accepts, dismissals and completions are already recorded by the v234 events (`RECOMMENDATION_*`); an impression event would be added when a ranker goes live.
3. **No automatic pooling.** Real students' records are not used for training unless a student opts in (off by default, separate from personalization and from the AI assistant) and a documented review has approved the training run.
4. **Minimum data:** only pseudonymous ids, numbers and dates already in the event schema; no note, card or task text; no names or emails; ids re-hashed per training run so an extract cannot be joined back to an account.
5. **Retention and deletion:** training extracts are deleted after each run; opting out deletes that student's rows from any extract; the model registry records which extract trained which model so affected models can be retrained.
6. **Separation:** synthetic and real datasets carry different labels and live in different folders; a real-data model must be evaluated on held-out consenting students before any claim, and replacing a live model needs written approval plus a passing evaluation.
7. **Position bias:** logged taps depend on the order the old engine used; a consented A/B test is required before claiming a new order helps.
