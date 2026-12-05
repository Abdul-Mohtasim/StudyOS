"use strict";
/* Finds and verifies the model the registry approves. READ-ONLY: it never writes the registry. It is the Node counterpart of Registry.resolve() in ml/studyos_ml/registry.py:
   a model is returned only for the registered PRODUCTION version, only if the file still matches its registered SHA-256, and only if the artifact's feature columns equal the
   registered feature schema. In every other case the caller gets { source: "fallback" } and must use the existing StudyOS rules. Quarantining a changed file is done by the Python registry. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createScorer } = require("./scorer");

function sha256File(p) { return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"); }
function resolveModel(registryPath, artifactsDir, name) {
  let reg; try { reg = JSON.parse(fs.readFileSync(registryPath, "utf8")); } catch (e) { return { source: "fallback", fallback: null, reason: "registry could not be read" }; }
  const m = reg && reg.models && Object.prototype.hasOwnProperty.call(reg.models, name) ? reg.models[name] : null;
  if (!m) return { source: "fallback", fallback: null, reason: "unknown model" };
  const fb = m.fallback || null; if (!m.production) return { source: "fallback", fallback: fb, reason: "no model is approved for production" };
  const e = m.versions && m.versions[m.production]; if (!e || e.status !== "production" || e.tier !== "candidate") return { source: "fallback", fallback: fb, reason: "the production entry is not an approved candidate" };
  const p = path.join(artifactsDir, e.artifact.path); let actual; try { actual = sha256File(p); } catch (_) { return { source: "fallback", fallback: fb, reason: "artifact file is missing" }; }
  if (actual !== e.artifact.sha256) return { source: "fallback", fallback: fb, reason: "artifact content does not match its registered SHA-256" };
  let art; try { art = JSON.parse(fs.readFileSync(p, "utf8")); } catch (_) { return { source: "fallback", fallback: fb, reason: "artifact is not valid JSON" }; }
  if (JSON.stringify(art.features) !== JSON.stringify(e.feature_schema.features)) return { source: "fallback", fallback: fb, reason: "artifact features differ from the registered feature schema" };
  let scorer; try { scorer = createScorer(art); } catch (err) { return { source: "fallback", fallback: fb, reason: "artifact is not a valid model: " + err.message }; }
  return { source: "model", name, version: m.production, scorer, featureSchemaHash: e.feature_schema.schema_hash, fallback: fb };
}
/* For tests and tools: load one artifact by path and check its hash. */
function loadArtifact(p, expectedSha256) {
  const actual = sha256File(p); if (expectedSha256 && actual !== expectedSha256) { const err = new Error("artifact content does not match the expected SHA-256"); err.code = "HASH_MISMATCH"; throw err; }
  return { artifact: JSON.parse(fs.readFileSync(p, "utf8")), sha256: actual };
}
module.exports = { resolveModel, loadArtifact, sha256File };
