// The unit tests' sample data, typed against the API's contract. fixtures.json is a copy of
// src/frontend/__tests__/fixtures.ts that a unit test keeps the same (browser-fixtures.test.ts).
import { readFileSync } from "node:fs";

export const {
  collab,
  EXPECTATIONS,
  expectationsDetails,
  killBill,
  OLIVIA,
  oliviaDetails,
  OPHELIA,
  opheliaDetails,
  PATIENT_ZERO,
  patientZeroDetails,
  PHOEBE,
  phoebe,
  phoebeDetails,
  PUNISHER,
  similarWeb,
  soundOk,
  TAYLOR,
  taylorDetails,
  VAMPIRE,
  vampireDetails,
} = JSON.parse(readFileSync(new URL("fixtures.json", import.meta.url), "utf8"));
